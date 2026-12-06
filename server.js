const express = require('express');
const Database = require('better-sqlite3');
const crypto = require('crypto');
const path = require('path');

const KEY_ID = process.env.RAZORPAY_KEY_ID, KEY_SECRET = process.env.RAZORPAY_KEY_SECRET;
const db = new Database(process.env.DB || (process.env.VERCEL ? '/tmp/oro-v2.db' : 'oro-v2.db'));
db.exec(`
CREATE TABLE IF NOT EXISTS rooms(id INTEGER PRIMARY KEY, name TEXT, type TEXT, blurb TEXT, price INTEGER, sleeps INTEGER, units INTEGER);
CREATE TABLE IF NOT EXISTS bookings(id INTEGER PRIMARY KEY, room_id INTEGER, name TEXT, email TEXT, phone TEXT,
  check_in TEXT, check_out TEXT, guests INTEGER, qty INTEGER, total INTEGER, status TEXT, order_id TEXT, payment_id TEXT,
  created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS messages(id INTEGER PRIMARY KEY, name TEXT, email TEXT, body TEXT, created TEXT DEFAULT CURRENT_TIMESTAMP);
`);
if (!db.prepare('SELECT COUNT(*) c FROM rooms').get().c) {
  const ins = db.prepare('INSERT INTO rooms(name,type,blurb,price,sleeps,units) VALUES (?,?,?,?,?,?)');
  [
    ['Orchard Room', 'room', 'A cosy double with a window onto the apple trees.', 3200, 2, 4],
    ['Deodar Loft', 'room', 'Timber-lined loft with a sit-out and a daybed for a third guest.', 4500, 3, 3],
    ['Star Room', 'stargazing', 'A glass-roofed room: lie in bed and watch the Milky Way on clear nights.', 6800, 2, 2],
    ['Star Terrace Suite', 'stargazing', 'Suite with a private terrace, reclining chairs and a guided sky session.', 8800, 3, 1],
    ['Bunk Dorm', 'dorm', 'Ten bunk beds with lockers, reading lights and curtains. Price is per bed.', 900, 10, 10],
  ].forEach(r => ins.run(...r));
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const nights = (a, b) => Math.round((new Date(b) - new Date(a)) / 864e5);
const today = () => new Date().toISOString().slice(0, 10);
// Counts paid/confirmed bookings, plus unpaid ones held for 15 minutes.
const used = db.prepare(`SELECT COALESCE(SUM(qty),0) c FROM bookings WHERE room_id=? AND check_in<? AND check_out>?
  AND (status IN ('paid','confirmed') OR (status='pending' AND created>datetime('now','-15 minutes')))`);

function checkDates(a, b) {
  if (!DATE.test(a || '') || !DATE.test(b || '')) return 'Choose valid check-in and check-out dates.';
  if (a < today()) return 'Check-in cannot be in the past.';
  const n = nights(a, b);
  if (n < 1) return 'Check-out must be after check-in.';
  if (n > 30) return 'Stays are limited to 30 nights online.';
  return null;
}
const validContact = (n, e) => n?.trim() && /^\S+@\S+\.\S+$/.test(e || '');

const app = express();
app.use(express.json({ limit: '10kb' }));
app.use(express.static(path.join(__dirname, 'public')));

app.get('/api/rooms', (req, res) => {
  const { check_in, check_out } = req.query;
  const rooms = db.prepare('SELECT * FROM rooms').all();
  if (!checkDates(check_in, check_out)) rooms.forEach(r => (r.left = r.units - used.get(r.id, check_out, check_in).c));
  res.json(rooms);
});

app.post('/api/bookings', async (req, res) => {
  const { room_id, name, email, phone, check_in, check_out, guests } = req.body || {};
  const err = checkDates(check_in, check_out);
  if (err) return res.status(400).json({ error: err });
  if (!validContact(name, email) || !/^[+\d][\d\s-]{7,15}$/.test(phone || ''))
    return res.status(400).json({ error: 'Enter your name, a valid email and a phone number.' });
  const room = db.prepare('SELECT * FROM rooms WHERE id=?').get(room_id);
  if (!room) return res.status(400).json({ error: 'Choose a room.' });
  const g = Math.floor(Number(guests)), dorm = room.type === 'dorm';
  if (!(g >= 1 && g <= room.sleeps)) return res.status(400).json({ error: `${room.name} sleeps up to ${room.sleeps} guests.` });
  const qty = dorm ? g : 1, n = nights(check_in, check_out), total = room.price * qty * n;

  const hold = db.transaction(() => {
    if (room.units - used.get(room.id, check_out, check_in).c < qty) return null;
    return db.prepare(`INSERT INTO bookings(room_id,name,email,phone,check_in,check_out,guests,qty,total,status) VALUES (?,?,?,?,?,?,?,?,?,?)`)
      .run(room.id, name.trim(), email.trim(), phone.trim(), check_in, check_out, g, qty, total, KEY_ID ? 'pending' : 'confirmed').lastInsertRowid;
  });
  const id = hold();
  if (!id) return res.status(409).json({ error: `${room.name} is full for those dates. Try other dates or another stay type.` });
  const ref = `OKG-${String(id).padStart(5, '0')}`, out = { ref, total, room: room.name };

  if (!KEY_ID) return res.status(201).json({ ...out, demo: true }); // no gateway keys: pay-at-stay mode
  try {
    const r = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Basic ' + Buffer.from(`${KEY_ID}:${KEY_SECRET}`).toString('base64') },
      body: JSON.stringify({ amount: total * 100, currency: 'INR', receipt: ref }),
    });
    if (!r.ok) throw new Error(await r.text());
    const order = await r.json();
    db.prepare('UPDATE bookings SET order_id=? WHERE id=?').run(order.id, id);
    res.status(201).json({ ...out, order_id: order.id, key_id: KEY_ID, amount: total * 100 });
  } catch (e) {
    db.prepare("UPDATE bookings SET status='failed' WHERE id=?").run(id);
    res.status(502).json({ error: 'Payment could not be started. Please try again.' });
  }
});

// Razorpay Checkout calls this after payment; the signature proves the payment is genuine.
app.post('/api/payments/verify', (req, res) => {
  const { razorpay_order_id: o, razorpay_payment_id: p, razorpay_signature: s } = req.body || {};
  if (!KEY_SECRET || !o || !p || !s) return res.status(400).json({ error: 'Invalid payment details.' });
  const expect = crypto.createHmac('sha256', KEY_SECRET).update(`${o}|${p}`).digest('hex');
  const ok = s.length === expect.length && crypto.timingSafeEqual(Buffer.from(s), Buffer.from(expect));
  if (!ok) return res.status(400).json({ error: 'Payment could not be verified.' });
  const b = db.prepare("UPDATE bookings SET status='paid', payment_id=? WHERE order_id=?").run(p, o);
  if (!b.changes) return res.status(404).json({ error: 'Booking not found.' });
  res.json({ ok: true });
});

app.post('/api/contact', (req, res) => {
  const { name, email, body } = req.body || {};
  if (!validContact(name, email) || !body?.trim()) return res.status(400).json({ error: 'Add your name, email and message.' });
  db.prepare('INSERT INTO messages(name,email,body) VALUES (?,?,?)').run(name.trim(), email.trim(), body.trim().slice(0, 2000));
  res.status(201).json({ ok: true });
});

app.get('/api/admin/bookings', (req, res) => {
  if (req.get('x-admin-key') !== (process.env.ADMIN_KEY || 'change-me')) return res.sendStatus(401);
  res.json({
    bookings: db.prepare('SELECT b.*, r.name room FROM bookings b JOIN rooms r ON r.id=b.room_id ORDER BY b.check_in').all(),
    messages: db.prepare('SELECT * FROM messages ORDER BY id DESC').all(),
  });
});

app.listen(process.env.PORT || 3000, () => console.log(`Oro ka ghar on http://localhost:${process.env.PORT || 3000}${KEY_ID ? '' : ' (no Razorpay keys: pay-at-stay mode)'}`));
