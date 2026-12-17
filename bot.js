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

app.get('/', async (req, res) => {
  if (isReady) return res.send('<h1 style="text-align:center">✅ البوت مربوط و خدام!</h1>');
  if (!lastQR) return res.send('<h1 style="text-align:center">⏳ كنوجد QR... عاود رفرشي</h1><script>setTimeout(()=>location.reload(),3000)</script>');
  const img = await qrcode.toDataURL(lastQR);
  res.send(`<div style="text-align:center"><h1>سكاني هاد QR بواتساب</h1><img src="${img}" style="width:300px;height:300px"><script>setTimeout(()=>location.reload(),20000)</script></div>`);
});
app.listen(PORT, '0.0.0.0', () => console.log(`QR خدامة على ${PORT}`));

const groq = new Groq({ apiKey: 'حطي هنا المفتاح ديال Groq' });
const PRODUCTS = { 'مشطة حرارية': 150, 'بلاك مزيان': 130, 'بلاك عادي': 50, 'باك ديال المكياج فيه 30 بياسة': 200, 'باك مكياج 15 بياسة': 100, 'باك مكياج + بلاك': 250 };

let users = new Map();
try { if (fs.existsSync('users.json')) { let s = JSON.parse(fs.readFileSync('users.json','utf8')); users = new Map(Object.entries(s)); } } catch(e){}
function saveUsers() { try { fs.writeFileSync('users.json', JSON.stringify(Object.fromEntries(users), null, 2)); } catch(e){} }

function normalize(text) { return text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/[^a-z0-9\u0600-\u06FF\s]/g, ' ').replace(/\s+/g, ' ').trim(); }
function isArabic(t){ return /[\u0600-\u06FF]/.test(t); }
function detectLang(raw, norm){ const fr = ['bonjour','salut','je veux','commander','prix','livraison','produit','merci','combien','disponible','pack','recu','annuler']; if (fr.some(w=>norm.includes(w))) return 'fr'; if (isArabic(raw)) return 'ar'; return 'la'; }
function detectProduct(norm){
  if (norm.includes('باك') || norm.includes('bak') || norm.includes('pack')) { if (norm.includes('250') || norm.includes('بلاك') || norm.includes('black')) return 'باك مكياج + بلاك'; if (norm.includes('200') || norm.includes('30')) return 'باك ديال المكياج فيه 30 بياسة'; if (norm.includes('100') || norm.includes('15')) return 'باك مكياج 15 بياسة'; if (norm.includes('150') || norm.includes('130') || norm.includes('50')) return 'NEED_PACK_CLARIFY'; return 'NEED_CHOICE'; }
  if (norm.includes('مشطة') || norm.includes('مشطه') || norm.includes('mchta') || norm.includes('mechta') || norm.includes('brosse') || norm.includes('lisseur')) return 'مشطة حرارية';
  if (norm.includes('130')) return 'بلاك مزيان'; if (norm.includes('150')) return 'مشطة حرارية'; if (norm.includes('250')) return 'باك مكياج + بلاك'; if (norm.includes('200')) return 'باك ديال المكياج فيه 30 بياسة'; if (norm.includes('100')) return 'باك مكياج 15 بياسة'; if (norm.includes('50')) return 'بلاك عادي';
  if (norm.includes('بلاك مزيان') || norm.includes('black mzyan')) return 'بلاك مزيان';
  if ((norm.includes('مكياج') || norm.includes('makeup')) && (norm.includes('بلاك') || norm.includes('black'))) return 'باك مكياج + بلاك';
  if (norm.includes('بلاك عادي') || norm.includes('black 3adi')) return 'بلاك عادي';
  if (norm.includes('بلاك') || norm.includes('black')) return 'NEED_BLACK_CHOICE'; return null;
}

function saveOrder(order, status = 'جديدة'){
  const data = { 'السمية': order.name, 'المدينة': order.city, 'النمرة': order.phone, 'البرودوي': order.product, 'الثمن': order.price + ' درهم', 'التاريخ': new Date().toLocaleDateString('en-GB'), 'الحالة': status, time: new Date().toISOString() };
  try { let all = []; if (fs.existsSync('orders.json')) all = JSON.parse(fs.readFileSync('orders.json','utf8')); all.push(data); fs.writeFileSync('orders.json', JSON.stringify(all,null,2)); } catch(e){ console.log(e); }
  console.log('✅ كموند جديدة:', data);
}

async function handleMessage(from, rawText, reply) {
  try{
    if(!rawText) return; let normText = normalize(rawText); let lang = detectLang(rawText, normText);
    if(!users.has(from)) users.set(from,{product:null, step:'start', name:null, city:null, phone:null});
    let user = users.get(from);
    let displayName = user.name ? user.name : '';

    // 1 - السلام: مرة وحدة، بلا معاودة، و بالسمية إلا كان معروف
    if (normText.includes('سلام') || normText.includes('slm') || normText.includes('salam') || normText.includes('bonjour') || normText.includes('salut') || normText.includes('hi')) {
      if (user.step !== 'start' && user.step !== 'done') {
        // وسط الكموند، ما نعاودوش السلام
      } else {
        user.step = 'start';
        if (lang === 'fr') {
          await reply(displayName ? `Bonjour ${displayName} ❤️ bienvenue, chnu bghiti?` : `Bonjour ❤️ bienvenue, chnu bghiti?`);
        } else {
          await reply(displayName ? `مرحبا ${displayName} ❤️ شنو بغيتي؟` : `مرحبا ❤️ مرحبا بيك، شنو بغيتي؟`);
        }
        return;
      }
    }

    if (normText.includes('شكرا') || normText.includes('chokran') || normText.includes('merci')) {
      await reply(displayName ? `مرحبا بيك فأي وقت ${displayName} ❤️` : `مرحبا بيك فأي وقت ❤️`);
      return;
    }

    // 2 - شنو كتبيعو / شنو عندك / شحال الثمن - كيجاوب بالمنتجات نيشان
    if (normText.includes('ثمن') || normText.includes('شحال') || normText.includes('prix') || normText.includes('chhal') || normText.includes('شنو عند') || normText.includes('شنو كتبيعو') || normText.includes('اش كتبيعو') || normText.includes('كتبيعو') || normText.includes('شنو كاين') || normText.includes('اش عندك')) {
      await reply(`عندنا 😍:\nمشطة حرارية 150 درهم\nبلاك مزيان 130 درهم\nبلاك عادي 50 درهم\nباك مكياج 30 بياسة 200 درهم\nباك مكياج 15 بياسة 100 درهم\nباك مكياج + بلاك 250 درهم\nو التوصيل فابور`);
      return;
    }

    let f = detectProduct(normText);
    if (f === 'NEED_CHOICE') { await reply(displayName ? `مرحبا ${displayName} 💕 واش بغيتي باك 200 درهم (30 بياسة) ولا باك 100 درهم (15 بياسة)؟` : `مرحبا 💕 واش بغيتي باك 200 درهم (30 بياسة) ولا باك 100 درهم (15 بياسة)؟`); return; }
    if (f === 'NEED_PACK_CLARIFY') { await reply(displayName ? `مرحبا ${displayName} 💕 الباك كاين غير 200 و 100 و 250، و 150 راه ديال المشطة. شنو بغيتي؟` : `مرحبا 💕 الباك كاين غير 200 و 100 و 250، و 150 راه ديال المشطة. شنو بغيتي؟`); return; }
    if (f === 'NEED_BLACK_CHOICE') { await reply(displayName ? `مرحبا ${displayName}، واش بغيتي بلاك مزيان 130 ولا بلاك عادي 50؟` : `مرحبا، واش بغيتي بلاك مزيان 130 ولا بلاك عادي 50؟`); return; }

    if (f) {
      user.product = f;
      user.step = 'ask_name';
      saveUsers();
      await reply(`واخا 😍 ${f} ب ${PRODUCTS[f]} درهم و التوصيل فابور.\nإلا كنتي مهتمة، صيفطي ليا معلوماتك باش نأكدو الكموند.\n\nشنو سميتك؟`);
      return;
    }

    // 3 - كيسول كل حاجة بوحدها، بلا عنوان
    if (user.step === 'ask_name' && user.product) {
      user.name = rawText.trim();
      user.step = 'ask_city';
      saveUsers();
      await reply(`مزيان ${user.name} ❤️\nمن أي مدينة نتي؟`);
      return;
    }

    if (user.step === 'ask_city' && user.product) {
      user.city = rawText.trim();
      user.step = 'ask_phone';
      saveUsers();
      await reply(`واخا، ${user.city} ❤️\nشنو النمرة ديالك؟`);
      return;
    }

    if (user.step === 'ask_phone' && user.product) {
      let phoneMatch = rawText.match(/(\+212|0)[\s\-]?[6-7][\s\-]?\d{2}[\s\-]?\d{2}[\s\-]?\d{2}[\s\-]?\d{2}/);
      if (!phoneMatch) {
        await reply(`عافاك صيفطي ليا النمرة ديالك بوحدها، مثال: 0775123456`);
        return;
      }
      user.phone = phoneMatch[0];
      saveUsers();
      saveOrder({ name: user.name, city: user.city, phone: user.phone, product: user.product, price: PRODUCTS[user.product] });
      await reply(`واخا ❤️ الكموند ديالك هي:\n\n━━━━━━━━━━━━\nالاسم: ${user.name}\nالمدينة: ${user.city}\nالنمرة: ${user.phone}\nالبرودوي: ${user.product} ب ${PRODUCTS[user.product]} درهم\nالتوصيل: فابور\n━━━━━━━━━━━━\n\nغادي نعيطو ليك باش نأكدوها. شكرا ليك`);
      user.step = 'done';
      saveUsers();
      return;
    }

    try{
      const chat = await groq.chat.completions.create({ model: 'llama-3.3-70b-versatile', messages: [{ role:'system', content: `جاوب غير بالدارجة المغربية، بطريقة زوينة و قصيرة. ممنوع تقول كلمة "زين" و ممنوع تقول "رجعتي عوتاني" و ممنوع تقول "مرحبا بيك" جوج مرات. ممنوع تقول "واش بغيتي نكموندي كتب اه". قول "إلا كنتي مهتمة". إلا كان الكليان معروف، عيط ليه بسميتو مرة وحدة و قولي "مرحبا". إلا سولك "شنو كتبيعو" جاوبو بقائمة المنتجات. كتبيعي: مشطة 150، بلاك مزيان 130، بلاك عادي 50، باك 30 بياسة 200، باك 15 بياسة 100، باك + بلاك 250. التوصيل فابور.` }, { role:'user', content: rawText }], temperature: 0.7, max_tokens: 200 });
      await reply(chat.choices[0].message.content);
    } catch(e){ await reply(displayName ? `مرحبا ${displayName} ❤️ شنو بغيتي؟` : `مرحبا ❤️ مرحبا بيك، شنو بغيتي؟`); }
  } catch(err){ console.log('خطأ:', err); }
}

async function startBot() {
  const { state, saveCreds } = await useMultiFileAuthState('auth_info');
  sock = makeWASocket({ auth: state, logger: pino({ level: 'silent' }), printQRInTerminal: false, browser: ['Trumi Bot', 'Chrome', '1.0'] });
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
        const from = m.key.remoteJid; let rawText = m.message.conversation || m.message.extendedTextMessage?.text || '';
        if (m.message.audioMessage || m.message.pttMessage) { try { const stream = await downloadContentFromMessage(m.message.audioMessage || m.message.pttMessage, 'audio'); let chunks = []; for await (const chunk of stream) chunks.push(chunk); fs.writeFileSync('audio.ogg', Buffer.concat(chunks)); const tr = await groq.audio.transcriptions.create({ file: fs.createReadStream('audio.ogg'), model: 'whisper-large-v3', language: 'ar', response_format: 'text' }); rawText = tr; } catch(e) { await sock.sendMessage(from, { text: 'سمحي ليا، ما سمعتش مزيان، عاودي صيفطي الميساج الصوتي' }); continue; } }
        if (!rawText) continue;
        await handleMessage(from, rawText.trim(), async (txt) => { await sock.sendMessage(from, { text: txt }); });
      } catch(e) { console.log('خطأ:', e); }
    }
  });
}
startBot();
