const { default: makeWASocket, useMultiFileAuthState, DisconnectReason, downloadContentFromMessage } = require('@whiskeysockets/baileys');
const qrcode = require('qrcode');
const Groq = require('groq-sdk');
const fs = require('fs');
const pino = require('pino');
const express = require('express');
const app = express();
const PORT = process.env.SERVER_PORT || process.env.PORT || 3000;
let lastQR = '';
let isReady = false;
let sock = null;
let processedIds = new Set();

app.get('/', async (req, res) => {
  if (isReady) return res.send('<h1 style="text-align:center">✅ البوت مربوط و خدام!</h1>');
  if (!lastQR) return res.send('<h1 style="text-align:center">⏳ كنوجد QR... عاود رفرشي</h1><script>setTimeout(()=>location.reload(),3000)</script>');
  const img = await qrcode.toDataURL(lastQR);
  res.send(`<div style="text-align:center"><h1>سكاني هاد QR بواتساب</h1><img src="${img}" style="width:300px;height:300px"><script>setTimeout(()=>location.reload(),20000)</script></div>`);
});
app.listen(PORT, '0.0.0.0', () => console.log(`QR خدامة على ${PORT}`));

const groq = new Groq({ apiKey: 'حطي هنا المفتاح ديال Groq' });
const GOOGLE_SHEET_URL = 'https://script.google.com/macros/s/AKfycbwOmIYYXegA0gzEdbAWeaPItxEmU53qLteBLjw2hPFkbQFG0T2EmepDPNVyxrPfyS1V6w/exec';
const PRODUCT = 'مكبر الشاشة';
const PRICE = 69;

let users = new Map();
try { if (fs.existsSync('users.json')) { let s = JSON.parse(fs.readFileSync('users.json','utf8')); users = new Map(Object.entries(s)); } } catch(e){}
function saveUsers() { try { fs.writeFileSync('users.json', JSON.stringify(Object.fromEntries(users), null, 2)); } catch(e){} }
function normalize(text) { return text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/[^a-z0-9\u0600-\u06FF\s]/g, ' ').replace(/\s+/g, ' ').trim(); }

function getShortName(fullName){
  if(!fullName) return '';
  let clean = fullName.replace(/فاس|بنسودة|سلا|كازا|مراكش|طنجة|الرباط|مكناس|اكادير|وجدة/gi,'').replace(/نمرتي|نمرة|رقمي|0[6-7][0-9\s\-]{8,}/g,'').replace(/\s+/g,' ').trim();
  let parts = clean.split(' ').filter(p=>p.length>1);
  return parts.slice(0,2).join(' ');
}

async function saveToSheet(order){
  try {
    let res = await fetch(GOOGLE_SHEET_URL, { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ date: new Date().toLocaleDateString('en-GB') + ' ' + new Date().toLocaleTimeString('en-GB'), name: order.name, city: order.city, phone: order.phone, product: order.product, price: order.price + ' درهم', status: 'جديدة' }) });
    let txt = await res.text();
    console.log('✅ Sheet رد:', txt);
  } catch(e){ console.log('❌ خطأ فـ Sheet:', e); }
}

function parseAllInOne(rawText){
  let phoneMatch = rawText.match(/(\+212|0)[\s\-]?[6-7][\s\-]?\d{2}[\s\-]?\d{2}[\s\-]?\d{2}[\s\-]?\d{2}/);
  let phone = phoneMatch ? phoneMatch[0].replace(/[\s\-]/g,'') : null;
  let rest = rawText;
  if (phoneMatch) rest = rest.replace(phoneMatch[0], ' ');
  rest = rest.replace(/نمرتي|نمرة|رقمي|رقم|هاتفي|تليفوني|تيليفوني/gi, ' ').replace(/\s+/g,' ').trim();
  let cities = ['الدار البيضاء','كازا','casablanca','الرباط','rabat','فاس','fes','مراكش','marrakech','طنجة','tanger','اكادير','agadir','مكناس','meknes','وجدة','oujda','القنيطرة','kenitra','تطوان','tetouan','الجديدة','el jadida','اسفي','safi','بني ملال','الناظور','nador','سلا','sale','تمارة','temara','برشيد','سطات','settat','خريبكة','تازة','الحسيمة','العرائش','بن سليمان','بنسودة','بنسوده','سيدي قاسم','ورزازات','الرشيدية','العيون','الداخلة','الصويرة','شفشاون'];
  let city = null;
  let lowerRest = rest.toLowerCase();
  for (let c of cities) { if (lowerRest.includes(c.toLowerCase())) { city = c; break; } }
  let name = rest;
  if (city) name = name.replace(new RegExp(city, 'gi'), ' ');
  name = name.replace(/في|من|انا|أنا|سميتي|اسميتي|اسمي|سمية/gi, ' ').replace(/\s+/g,' ').trim();
  name = getShortName(name);
  if (!name) name = getShortName(rest);
  return { name, city: city || '', phone };
}

async function handleMessage(from, rawText, reply) {
  try{
    if(!rawText) return; let normText = normalize(rawText);
    if(!users.has(from)) users.set(from,{step:'start', name:null, city:null, phone:null});
    let user = users.get(from);
    let displayName = getShortName(user.name);

    // 1 - إلا كان كيتسنى المعلومات فميساج واحد
    if (user.step === 'ask_all') {
      let parsed = parseAllInOne(rawText);
      if (!parsed.phone) { await reply(`عافاك، ما لقيتش النمرة فالميساج ❤️\nعاود صيفط ليا فميساج واحد: سميتك، مدينتك، و نمرتك`); return; }
      user.name = parsed.name; user.city = parsed.city; user.phone = parsed.phone; saveUsers();
      await saveToSheet({ name: user.name, city: user.city, phone: user.phone, product: PRODUCT, price: PRICE });
      await reply(`واخا ❤️ الكموند ديالك هي:\n\n━━━━━━━━━━━━\nالاسم: ${user.name}\nالمدينة: ${user.city}\nالنمرة: ${user.phone}\nالبرودوي: ${PRODUCT} ب ${PRICE} درهم\nالتوصيل: فابور\n━━━━━━━━━━━━\n\nغادي نعيطو ليك باش نأكدوها. شكرا ليك`);
      user.step = 'done'; saveUsers(); return;
    }

    // 2 - إلا صيفط نمرة نيشان بلا ما يقول بغيت نكموندي، حسبها كموند
    if (/(\+212|0)[\s\-]?[6-7][\s\-]?\d{2}[\s\-]?\d{2}[\s\-]?\d{2}[\s\-]?\d{2}/.test(rawText) && user.step !== 'done') {
      let parsed = parseAllInOne(rawText);
      if (parsed.phone) {
        user.name = parsed.name; user.city = parsed.city; user.phone = parsed.phone; saveUsers();
        await saveToSheet({ name: user.name, city: user.city, phone: user.phone, product: PRODUCT, price: PRICE });
        await reply(`واخا ❤️ الكموند ديالك هي:\n\n━━━━━━━━━━━━\nالاسم: ${user.name}\nالمدينة: ${user.city}\nالنمرة: ${user.phone}\nالبرودوي: ${PRODUCT} ب ${PRICE} درهم\nالتوصيل: فابور\n━━━━━━━━━━━━\n\nغادي نعيطو ليك باش نأكدوها. شكرا ليك`);
        user.step = 'done'; saveUsers(); return;
      }
    }

    // 3 - شنو كتبيعو / شحال الثمن - كيبقى كيتسنى المعلومات من بعدها
    if (normText.includes('كتبيع') || normText.includes('تبيع') || normText.includes('شنو عند') || normText.includes('اش عند') || normText.includes('شنو كاين') || normText.includes('ثمن') || normText.includes('شحال') || normText.includes('prix') || normText.includes('chhal')) {
      user.step = 'ask_all'; saveUsers();
      await reply(`عندنا مكبر الشاشة 😍\n\nبـ 69 درهم فقط و التوصيل فابور\nكيكبر ليك الشاشة ديال التليفون، مزيان للأفلام و الفيديوات.\n\nإلا كنتي مهتم، صيفط ليا فميساج واحد: سميتك، مدينتك، و نمرتك`);
      return;
    }

    // 4 - بغيت نكموندي - كيطلب كلشي فميساج واحد، بلا مثال ديال كليان حقيقي
    if (normText.includes('نكموندي') || normText.includes('نكوموندي') || normText.includes('بغيت') || normText.includes('مهتم') || normText.includes('bghit') || normText.includes('commander') || normText.includes('je veux')) {
      user.step = 'ask_all'; saveUsers();
      await reply(`واخا 😍 ${PRODUCT} ب ${PRICE} درهم و التوصيل فابور.\nباش نأكدو الكموند، صيفط ليا فميساج واحد: سميتك، مدينتك، و نمرتك`);
      return;
    }

    // 5 - السلام - غير السمية بوحدها، و "شنو حب الخاطر" ماشي "شنو بغيتي"
    if (normText.includes('سلام') || normText.includes('slm') || normText.includes('salam') || normText.includes('bonjour') || normText.includes('salut') || normText === 'hi') {
      user.step = 'start';
      await reply(displayName ? `مرحبا ${displayName} ❤️ شنو حب الخاطر؟` : `مرحبا ❤️ شنو حب الخاطر؟`);
      return;
    }

    if (normText.includes('شكرا') || normText.includes('chokran') || normText.includes('merci')) { await reply(displayName ? `مرحبا بيك فأي وقت ${displayName} ❤️` : `مرحبا بيك فأي وقت ❤️`); return; }

    try{
      const chat = await groq.chat.completions.create({ model: 'llama-3.3-70b-versatile', messages: [{ role:'system', content: `جاوب غير بالدارجة المغربية، قصير و زوين. كتبيع غير منتج واحد: مكبر الشاشة بـ 69 درهم و التوصيل فابور. ممنوع تقول مشطة و بلاك و باك مكياج و ممنوع تقول لوجيسيال. ممنوع تقول "شنو بغيتي"، قول "شنو حب الخاطر". ممنوع تعطي مثال فيه سمية أو نمرة ديال كليان حقيقي، إلا بغيتي تعطي مثال قول غير "سميتك، مدينتك، و نمرتك" بلا مثال. ممنوع تقول الميساج كامل ديال الكليان، قول غير سميتو. إلا كان الكليان مهتم، قولي ليه يصيفط كلشي فميساج واحد.` }, { role:'user', content: rawText }], temperature: 0.7, max_tokens: 200 });
      await reply(chat.choices[0].message.content);
    } catch(e){ await reply(displayName ? `مرحبا ${displayName} ❤️ شنو حب الخاطر؟` : `مرحبا ❤️ شنو حب الخاطر؟`); }
  } catch(err){ console.log('خطأ:', err); }
}

async function startBot() {
  const { state, saveCreds } = await useMultiFileAuthState('auth_info');
  sock = makeWASocket({ auth: state, logger: pino({ level: 'silent' }), printQRInTerminal: false, browser: ['Screen Bot', 'Chrome', '1.0'] });
  sock.ev.on('creds.update', saveCreds);
  sock.ev.on('connection.update', (update) => {
    const { connection, lastDisconnect, qr } = update;
    if (qr) { lastQR = qr; console.log('QR جديد'); }
    if (connection === 'close') { isReady = false; const shouldReconnect = lastDisconnect?.error?.output?.statusCode !== DisconnectReason.loggedOut; if (shouldReconnect) startBot(); else { if (fs.existsSync('auth_info')) fs.rmSync('auth_info', { recursive: true, force: true }); startBot(); } }
    if (connection === 'open') { isReady = true; lastQR = ''; console.log('الروبوت خدام دابا ✅'); }
  });
  sock.ev.on('messages.upsert', async ({ messages }) => {
    for (const m of messages) {
      try {
        if (!m.message || m.key.fromMe) continue; if (m.key.remoteJid === 'status@broadcast') continue;
        if (processedIds.has(m.key.id)) continue;
        processedIds.add(m.key.id); if (processedIds.size > 200) processedIds.clear();
        const from = m.key.remoteJid; let rawText = m.message.conversation || m.message.extendedTextMessage?.text || '';
        if (m.message.audioMessage || m.message.pttMessage) { try { const stream = await downloadContentFromMessage(m.message.audioMessage || m.message.pttMessage, 'audio'); let chunks = []; for await (const chunk of stream) chunks.push(chunk); fs.writeFileSync('audio.ogg', Buffer.concat(chunks)); const tr = await groq.audio.transcriptions.create({ file: fs.createReadStream('audio.ogg'), model: 'whisper-large-v3', language: 'ar', response_format: 'text' }); rawText = tr; } catch(e) { await sock.sendMessage(from, { text: 'سمحي ليا، ما سمعتش مزيان، عاودي صيفطي الميساج الصوتي' }); continue; } }
        if (!rawText) continue;
        await handleMessage(from, rawText.trim(), async (txt) => { await sock.sendMessage(from, { text: txt }); });
      } catch(e) { console.log('خطأ:', e); }
    }
  });
}
startBot();
