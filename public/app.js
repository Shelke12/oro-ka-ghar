
const $ = (s) => document.querySelector(s);
const today = new Date(); today.setMinutes(today.getMinutes()-today.getTimezoneOffset());
const minDate = today.toISOString().slice(0,10);
const checkIn = $('#checkIn'), checkOut = $('#checkOut');
checkIn.min = minDate; checkOut.min = minDate;
checkIn.addEventListener('change',()=>{checkOut.min=checkIn.value; if(checkOut.value && checkOut.value<=checkIn.value) checkOut.value='';});
$('#year').textContent = new Date().getFullYear();
document.querySelectorAll('.flip-card').forEach(card=>{
 const trigger=card.querySelector('.room-flip-trigger'), back=card.querySelector('.room-flip-return');
 trigger.addEventListener('click',()=>{card.classList.remove('is-front');card.classList.add('is-flipped');trigger.setAttribute('aria-expanded','true');back.focus();});
 back.addEventListener('click',()=>{card.classList.remove('is-flipped');card.classList.add('is-front');trigger.setAttribute('aria-expanded','false');trigger.focus();});
 card.addEventListener('pointerleave',()=>card.classList.remove('is-front'));
});
const toggle=$('.menu-toggle'), nav=$('.nav-links');
toggle.addEventListener('click',()=>{const open=nav.classList.toggle('open');toggle.setAttribute('aria-expanded',String(open));toggle.setAttribute('aria-label',open?'Close navigation':'Open navigation');});
nav.querySelectorAll('a').forEach(a=>a.addEventListener('click',()=>{nav.classList.remove('open');toggle.setAttribute('aria-expanded','false');toggle.setAttribute('aria-label','Open navigation');}));
const observer=new IntersectionObserver(entries=>entries.forEach(entry=>{if(entry.isIntersecting){entry.target.classList.add('visible');observer.unobserve(entry.target);}}),{threshold:.12});
document.querySelectorAll('.reveal').forEach(el=>observer.observe(el));
const roomSelect=$('#room'), status=$('#bookingStatus');
let rooms=[];
async function loadRooms(){
 try{const res=await fetch('/api/rooms');rooms=await res.json();roomSelect.innerHTML='<option value="">Select a room</option>'+rooms.map(r=>`<option value="${r.id}">${r.name} — ₹${Number(r.price).toLocaleString('en-IN')} / night</option>`).join('');}
 catch(e){roomSelect.innerHTML='<option value="">Unable to load rooms — please contact us</option>';}
}
loadRooms();
document.querySelectorAll('[data-room]').forEach(a=>a.addEventListener('click',()=>{const r=rooms.find(x=>x.name===a.dataset.room);if(r)roomSelect.value=r.id;}));
$('#bookingForm').addEventListener('submit',async e=>{
 e.preventDefault();status.textContent='Checking your dates…';
 const data=Object.fromEntries(new FormData(e.currentTarget).entries());
 data.guests=Number(data.guests);
 try{
  const response=await fetch('/api/bookings',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
  const result=await response.json();if(!response.ok)throw new Error(result.error||'Could not create booking.');
  if(result.order_id && window.Razorpay){
   const checkout=new Razorpay({key:result.key_id,amount:result.amount,currency:'INR',name:'Oro Ka Ghar',description:`${result.room} · ${result.ref}`,order_id:result.order_id,prefill:{name:data.name,email:data.email,contact:data.phone},theme:{color:'#24382e'},handler:async payment=>{
    const verify=await fetch('/api/payments/verify',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payment)});
    const verified=await verify.json();status.textContent=verify.ok?`Your payment is confirmed. Booking reference: ${result.ref}`:(verified.error||'Payment verification failed.');
   }});
   checkout.open();
  }else{status.textContent=`Thank you, ${data.name}. Your booking request is recorded. Reference: ${result.ref}. Total: ₹${Number(result.total).toLocaleString('en-IN')}. Payment can be made at the property.`;}
 }catch(err){status.textContent=err.message;}
});
$('#contactForm').addEventListener('submit',async e=>{
 e.preventDefault();const out=$('#contactStatus');out.textContent='Sending your message…';
 try{const response=await fetch('/api/contact',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(Object.fromEntries(new FormData(e.currentTarget).entries()))});const result=await response.json();if(!response.ok)throw new Error(result.error||'Message could not be sent.');out.textContent='Thank you for reaching out. Your message has been received.';e.currentTarget.reset();}
 catch(err){out.textContent=err.message;}
});
