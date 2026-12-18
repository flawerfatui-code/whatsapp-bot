const { default: makeWASocket, useMultiFileAuthState, DisconnectReason } = require('@whiskeysockets/baileys');
const qrcode = require('qrcode');
const Groq = require('groq-sdk');
const fs = require('fs');
const pino = require('pino');
const express = require('express');
const app = express();
const PORT = 25646;
let lastQR = '';
let isReady = false;

app.get('/', async (req, res) => {
  if (isReady) return res.send('<h1>✅ البوت مربوط و خدام!</h1>');
  if (!lastQR) return res.send('<h1>⏳ كنوجد QR... عاود رفرشي</h1><script>setTimeout(()=>location.reload(),3000)</script>');
  const img = await qrcode.toDataURL(lastQR);
  res.send(`<div style="text-align:center"><h1>سكاني هاد QR</h1><img src="${img}" style="width:300px;height:300px"><script>setTimeout(()=>location.reload(),20000)</script></div>`);
});
app.listen(PORT, '0.0.0.0', () => console.log('خدام على ' + PORT));

const groq = new Groq({ apiKey: 'حطي هنا المفتاح ديال Groq' });
const SHEET = 'https://script.google.com/macros/s/AKfycbwOmIYYXegA0gzEdbAWeaPItxEmU53qLteBLjw2hPFkbQFG0T2EmepDPNVyxrPfyS1V6w/exec';
const PRODUCT = 'مكبر الشاشة';
const PRICE = 69;

let users = new Map();
function saveUsers(){ try{ fs.writeFileSync('users.json', JSON.stringify(Object.fromEntries(users))); }catch(e){} }
try{ if(fs.existsSync('users.json')) users = new Map(Object.entries(JSON.parse(fs.readFileSync('users.json','utf8')))); }catch(e){}

async function saveToSheet(o){
  try{ await fetch(SHEET, { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ date: new Date().toLocaleString('en-GB'), name:o.name, city:o.city, phone:o.phone, product:o.product, price:o.price+' درهم', status:'جديدة' }) }); }catch(e){ console.log(e); }
}

async function startBot(){
  const { state, saveCreds } = await useMultiFileAuthState('auth_info');
  const sock = makeWASocket({ auth: state, logger: pino({level:'silent'}), printQRInTerminal:true, browser:['Bot','Chrome','1.0'] });
  sock.ev.on('creds.update', saveCreds);
  sock.ev.on('connection.update', (u)=>{
    if(u.qr){ lastQR=u.qr; console.log('QR جديد:'); qrcode.toString(u.qr,{type:'terminal',small:true},(e,url)=>console.log(url)); }
    if(u.connection==='open'){ isReady=true; lastQR=''; console.log('✅ البوت خدام'); }
    if(u.connection==='close'){ isReady=false; const re = u.lastDisconnect?.error?.output?.statusCode !== DisconnectReason.loggedOut; if(re) startBot(); else { if(fs.existsSync('auth_info')) fs.rmSync('auth_info',{recursive:true,force:true}); startBot(); } }
  });
  sock.ev.on('messages.upsert', async ({messages})=>{
    for(const m of messages){
      if(!m.message || m.key.fromMe) continue;
      const from=m.key.remoteJid;
      let txt=m.message.conversation || m.message.extendedTextMessage?.text || '';
      if(!txt) continue;
      txt=txt.trim();
      if(!users.has(from)) users.set(from,{step:'start',name:'',city:'',phone:''});
      let u=users.get(from);
      const send=async(t)=>await sock.sendMessage(from,{text:t});

      if(u.step==='ask_all'){
        let phoneMatch=txt.match(/(\+212|0)[\s\-]?[6-7][\s\-]?\d{2}[\s\-]?\d{2}[\s\-]?\d{2}[\s\-]?\d{2}/);
        if(!phoneMatch){ await send('عافاك، ما لقيتش النمرة ❤️\nعاود صيفط ليا فميساج واحد: سميتك، مدينتك، و نمرتك'); continue; }
        let phone=phoneMatch[0].replace(/[\s\-]/g,'');
        let rest=txt.replace(phoneMatch[0],' ').replace(/سميتي|اسمي|انا|في|من/gi,' ').trim();
        let cities=['كازا','الدار البيضاء','الرباط','فاس','مراكش','طنجة','اكادير','مكناس','وجدة','القنيطرة','تطوان','الجديدة','اسفي','سلا','تمارة','بني ملال','الناظور'];
        let city=''; for(let c of cities){ if(rest.toLowerCase().includes(c.toLowerCase())){ city=c; rest=rest.replace(new RegExp(c,'gi'),' '); break; } }
        let name=rest.replace(/\s+/g,' ').trim().split(' ').slice(0,2).join(' ');
        u.name=name; u.city=city; u.phone=phone; u.step='done'; saveUsers();
        saveToSheet({name,city,phone,product:PRODUCT,price:PRICE});
        await send(`واخا ❤️ الكموند ديالك:\n\nالاسم: ${name}\nالمدينة: ${city}\nالنمرة: ${phone}\nالبرودوي: ${PRODUCT} ب ${PRICE} درهم\nالتوصيل: فابور\n\nغادي نعيطو ليك نأكدوها. شكرا ليك`);
        continue;
      }
      let low=txt.toLowerCase();
      if(low.includes('ثمن')||low.includes('شحال')||low.includes('prix')||low.includes('chhal')||low.includes('بغيت')||low.includes('bghit')||low.includes('مهتم')||low.includes('commander')){
        u.step='ask_all'; saveUsers();
        await send(`عندنا ${PRODUCT} 😍\n\nبـ ${PRICE} درهم فقط و التوصيل فابور\nكيكبر ليك الشاشة ديال التليفون، مزيان للأفلام.\n\nإلا مهتم، صيفط ليا فميساج واحد: سميتك، مدينتك، و نمرتك`);
        continue;
      }
      try{
        const chat=await groq.chat.completions.create({ model:'llama-3.3-70b-versatile', messages:[{role:'system',content:'جاوب غير بالدارجة المغربية، قصيرة و زوينة. كتبيع غير مكبر الشاشة بـ 69 درهم و التوصيل فابور. إلا مهتم، قولو يصيفط سميتو و مدينتو و نمرتو فميساج واحد.'},{role:'user',content:txt}], temperature:0.7, max_tokens:200 });
        await send(chat.choices[0].message.content);
      }catch(e){ await send('مرحبا ❤️ شنو حب الخاطر؟'); }
    }
  });
}
startBot();
