# Oro Ka Ghar — Himalayan Homestay Website

A responsive, editorial-style website for Oro Ka Ghar in Naggar, Manali.

## Stack
- Node.js + Express
- SQLite (`better-sqlite3`)
- HTML, CSS and vanilla JavaScript
- Razorpay Checkout (optional; pay-at-stay demo mode when keys are absent)

## Run locally
1. Install Node.js 22.x.
2. Open a terminal in this folder.
3. Run `npm install`.
4. Start with `npm start`.
5. Visit http://localhost:3000.

## Environment variables
- `PORT` — optional server port (defaults to 3000)
- `DB` — optional SQLite database path (defaults to `oro-v2.db`)
- `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` — optional Razorpay credentials
- `ADMIN_KEY` — set a strong admin key before deployment

Never expose Razorpay secrets in frontend code or commit `.env`.

## Booking and payment
The existing API and database logic are retained:
- `GET /api/rooms`
- `POST /api/bookings`
- `POST /api/payments/verify`
- `POST /api/contact`
- `GET /api/admin/bookings` (requires `x-admin-key`)

When Razorpay keys are not configured, booking requests are stored in pay-at-stay demo mode. Configure test keys and complete an end-to-end payment test before accepting live payments.

## Original photography
All property photography is stored locally in `public/images/` as optimized WebP files. The image set includes the cabin, bedrooms, Star Room, Star Terrace Suite, dormitories, loft, lounge, bonfire, garden, pets, decks, moonrise and Himalayan views. No stock-photo URLs are used for property imagery.

Room cards map to the supplied original photographs:
- Orchard Room → `orchard-room.webp`
- Deodar Loft → `deodar-loft.webp`
- Star Room → `star-room.webp`
- Star Terrace Suite → `star-terrace-suite.webp`
- Bunk Dorm → `dorm-bunks.webp`

## Before going live
- The project pins Node.js 22.x for the native `better-sqlite3` dependency. On Vercel, make sure the project Node.js version is also set to 22.x.
- On Vercel, SQLite defaults to `/tmp/oro-v2.db` because the deployed application directory is read-only. Vercel's `/tmp` storage is temporary and may not be shared between function instances; use a durable database for bookings and messages before production.
- Verify all room names, descriptions, rates, capacity, availability and policies.
- Confirm contact details and map pin.
- Set a strong `ADMIN_KEY`.
- Configure and test production Razorpay credentials.
- Use HTTPS and arrange reliable SQLite backups.
- Confirm that the live hosting platform provides persistent storage for the SQLite database.
