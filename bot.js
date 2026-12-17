const { default: makeWASocket, useMultiFileAuthState, DisconnectReason, downloadContentFromMessage } = require('@whiskeysockets/baileys');
const qrcode = require('qrcode');
const Groq = require('groq-sdk');
const fs = require('fs');
const pino = require('pino');
const express = require('express');
const app = express();
const PORT = 25646;
let lastQR = '';
let isReady = false;
let sock = null;

// --- صفحة QR خفيفة ---
app.get('/', (req, res) => {
  if (isReady) return res.send('<h1 style="text-align:center">✅ البوت مربوط و خدام!</h1>');
  res.send(`
    <div style="text-align:center;font-family:sans-serif">
      <h2>سكاني هاد QR بواتساب</h2>
      <img id="qr" src="" style="width:300px;height:300px;border:1px solid #ddd">
      <p id="msg">كنوجد QR...</p>
      <script>
        async function loadQR(){
          try{
            const r = await fetch('/qr.json');
            const d = await r.json();
            if(d.ready){ document.body.innerHTML = '<h1 style="text-align:center">✅ البوت مربوط و خدام!</h1>'; return; }
            if(d.qr){ document.getElementById('qr').src = d.qr; document.getElementById('msg').innerText = 'QR جديد - سكانيه دابا'; }
          }catch(e){}
        }
        loadQR();
        setInterval(loadQR, 8000);
      </script>
    </div>
  `);
});

app.get('/qr.json', async (req, res) => {
  if (isReady) return res.json({ ready: true });
  if (!lastQR) return res.json({ qr: null });
  const img = await qrcode.toDataURL(lastQR);
  res.json({ qr: img });
});

app.listen(PORT, '0.0.0.0', () => console.log(`QR خدامة على ${PORT}`));

const SHEET_WEBHOOK_URL = 'حطي هنا الليان ديال Sheets';
const groq = new Groq({ apiKey: 'حطي هنا المفتاح ديال Groq' });

const PRODUCTS = { 'مكبر الشاشة': 69 };
const SHOP = 'Brund Shop';

let users = new Map();
try { if (fs.existsSync('users.json')) { let s = JSON.parse(fs.readFileSync('users.json','utf8')); users = new Map(Object.entries(s)); } } catch(e){}
function saveUsers() { try { fs.writeFileSync('users.json', JSON.stringify(Object.fromEntries(users), null, 2)); } catch(e){} }

const MALE_NAMES = ['محمد','احمد','يوسف','عمر','علي','كريم','سعيد','حسن','ابراهيم','خالد','عبد','سفيان','ايوب','انس','مهدي','ريان','امين','وليد','حمزة','ياسين','عادل','طارق','نبيل','رضا','عزيز'];
const FEMALE_NAMES = ['فاطمة','مريم','سارة','خديجة','زينب','سلمى','هاجر','ايمان','نور','امينة','سعاد','حياة','ريم','دنيا','شيماء','فاطمة الزهراء','ياسمين','اية','هبة','كوثر','سكينة','نادية'];
function detectGenderFromName(name) { if (!name) return null; let f = name.split(' ')[0]; if (MALE_NAMES.includes(f)) return 'male'; if (FEMALE_NAMES.includes(f)) return 'female'; return null; }
function detectGenderFromText(t) { if (t.includes('خويا') || t.includes('انا دري') || t.includes('انا ولد') || t.includes('انا راجل')) return 'male'; if (t.includes('اختي') || t.includes('ختي') || t.includes('انا بنت')) return 'female'; return null; }
function wordFor(g, lang) { if (lang === 'fr') return g === 'male' ? 'mon frère' : 'ma soeur'; return g === 'male' ? 'خويا' : 'زين'; }
function normalize(text) { return text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/[^a-z0-9\u0600-\u06FF\s]/g, ' ').replace(/\s+/g, ' ').trim(); }
function isArabic(t){ return /[\u0600-\u06FF]/.test(t); }
function detectLang(raw, norm){ const fr = ['bonjour','salut','je veux','commander','prix','livraison','produit','merci','combien','disponible']; if (fr.some(w=>norm.includes(w))) return 'fr'; if (isArabic(raw)) return 'ar'; return 'la'; }

async function saveToSheet(order, status = 'جديدة'){
  const data = { 'السمية': order.name, 'المدينة + العنوان': order.city, 'النمرة': order.phone, 'البرودوي': order.product, 'الثمن': order.price + ' درهم', 'التاريخ': new Date().toLocaleDateString('en-GB'), 'الحالة': status };
  try { let all = []; if (fs.existsSync('orders.json')) all = JSON.parse(fs.readFileSync('orders.json','utf8')); all.push({...data, time: new Date().toISOString()}); fs.writeFileSync('orders.json', JSON.stringify(all,null,2)); } catch(e){}
  try { if (!SHEET_WEBHOOK_URL || SHEET_WEBHOOK_URL.includes('حطي هنا')) return; await fetch(SHEET_WEBHOOK_URL, { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(data) }); } catch(e){}
}
async function updateSheetStatus(phone, name, newStatus){
  try { if (fs.existsSync('orders.json')) { let all = JSON.parse(fs.readFileSync('orders.json','utf8')); for (let o of all) { if (o['النمرة'] === phone) o['الحالة'] = newStatus; } fs.writeFileSync('orders.json', JSON.stringify(all,null,2)); } } catch(e){}
  try { if (!SHEET_WEBHOOK_URL || SHEET_WEBHOOK_URL.includes('حطي هنا')) return; await fetch(SHEET_WEBHOOK_URL, { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ action: 'update', 'النمرة': phone, 'السمية': name, 'الحالة': newStatus }) }); } catch(e){}
}

async function askAI(userText, lang, gender){
  try{
    const w = wordFor(gender, lang);
    const inst = lang==='fr' ? `Réponds en français simple, poliment.` : `جاوب غير بالدارجة المغربية، بحال بنت مغربية كتهضر مع صاحبتها، بطريقة زوينة و حنينة و قصيرة. ممنوع تجاوب بالعربية الفصحى، ممنوع تقول المرجو و سوف و تفضل. قول زين للبنت، و قول خويا للدري. ممنوع تقول زين ديالي.`;
    const chat = await groq.chat.completions.create({ model: 'llama-3.3-70b-versatile', messages: [ { role:'system', content: `${inst} كتبيعي: مكبر الشاشة ديال التليفون 69 درهم، التوصيل مجاني. ما كاين حتى عرض دابا. المحل: Brund Shop. نادي عليه بـ ${w}.` }, { role:'user', content: userText } ], temperature: 0.7, max_tokens: 200 });
    return chat.choices[0].message.content;
  }catch(e){ return null; }
}

async function handleMessage(from, rawText, reply) {
  try{
    if(!rawText) return; let normText = normalize(rawText); let lang = detectLang(rawText, normText); let id = from;
    if(!users.has(id)) users.set(id,{product:null, waitingInfo:false, name:null, ordered:false, phone:null, gender:null});
    let user = users.get(id); let gFromText = detectGenderFromText(normText); if (gFromText) { user.gender = gFromText; saveUsers(); }
    let gender = user.gender || 'female'; let W = wordFor(gender, lang);
    const L = {
      ar: { salam:`سلام ${W} ❤️ مرحبا بيك ف ${SHOP}، شنو بغيتي؟`, salamBack:(n)=>`سلام ${n} ❤️ مرحبا بيك عاود تاني، شنو بغيتي ${W}؟`, askProduct:`شنو بغيتي ${W}؟ 😍 عندنا مكبر الشاشة ديال التليفون بـ 69 درهم و التوصيل فابور`, askInfo:(p,pr)=>`واخا ${W} 😍 ${p} ب ${pr} درهم و التوصيل فابور. صيفطي ليا سميتك و المدينة و النمرة ديالك`, confirm:(n,c,ph,p,pr)=>`واخا ${W} ❤️ الكموند ديالك هي: ${n}، ${c}، النمرة ${ph}، ${p} ب ${pr} درهم و التوصيل فابور. غادي نعيطو ليك باش نأكدوها. شكرا ليك`, bye:`مرحبا بيك فأي وقت ${W} ❤️ شكرا ليك`, ack:(n)=>`واخا ${W} ❤️ صافي الكموند تسجلات، غادي نعيطو ليك باش نأكدوها. بغيتي شي حاجة اخرى؟`, delivered:(n)=>`بصحتك ${W} ❤️ الله يبارك فيك. شكرا على الثقة ديالك، إلا احتاجيتي شي حاجة مرحبا بيك فأي وقت`, cancelled:(n)=>`واخا ${W}، صافي حيدناها ليك. سمحي لينا، إلا بدلتي رايك مرحبا بيك فأي وقت ❤️`, priceList:`عندنا ${W} 😍:\nمكبر الشاشة ديال التليفون - 69 درهم فقط\nالتوصيل مجاني لجميع المدن` },
      la: { salam:`slm ${W} ❤️ mrhba bik f ${SHOP}. chnu bghiti?`, salamBack:(n)=>`slm ${n} ❤️ mrhba bik 3awtani. chnu bghiti ${W}?`, askProduct:`chnu bghiti ${W}? 😍 3ndna mokabir chacha dyal telephone b 69 dh w tawsil fabour`, askInfo:(p,pr)=>`wakha ${W} 😍 ${p} b ${pr} dh w tawsil fabour. sifti liya smiytek w lmdina w nmra dyalk`, confirm:(n,c,ph,p,pr)=>`wakha ${W} ❤️ l commande dyalk hiya: ${n}, ${c}, nmra ${ph}, ${p} b ${pr} dh w tawsil fabour. ghadi n3ayto lik bach n2akdo. chokran lik`, bye:`mrhba bik f ay wa9t ${W} ❤️ chokran lik`, ack:(n)=>`wakha ${W} ❤️ safi l commande tsejlat, ghadi n3ayto lik bach n2akdo. bghiti chi haja akhra?`, delivered:(n)=>`bse7tek ${W} ❤️ lah ybarek fik. chokran 3la ti9tek, ila 7tajiti chi haja mrhba bik f ay wa9t`, cancelled:(n)=>`wakha ${W}, safi 7yednaha lik. sm7i lina, ila bedelti rayek mrhba bik f ay wa9t ❤️`, priceList:`3ndna ${W} 😍:\nmokabir chacha dyal telephone - 69 dh\ntawsil fabour ljami3 lmodon` },
      fr: { salam:`Bonjour ${W} ❤️ bienvenue chez ${SHOP}. Que souhaitez-vous?`, salamBack:(n)=>`Bonjour ${n} ❤️ bienvenue à nouveau. Souhaitez-vous quelque chose ${W}?`, askProduct:`Quel produit vous a plu ${W}? 😍 Nous avons l’agrandisseur d’écran à 69 dh et livraison gratuite`, askInfo:(p,pr)=>`D’accord ${W} 😍 ${p} à ${pr} dh et livraison gratuite. Envoie-moi ton nom, ta ville et ton numéro`, confirm:(n,c,ph,p,pr)=>`D’accord ${W} ❤️ ta commande est: ${n}, ${c}, numéro ${ph}, ${p} à ${pr} dh et livraison gratuite. On va t’appeler pour confirmer. Merci`, bye:`Bienvenue à tout moment ${W} ❤️ Merci`, ack:(n)=>`D’accord ${W} ❤️ ta commande est enregistrée, on va t’appeler pour confirmer. Tu veux autre chose?`, delivered:(n)=>`Bse7tek ${W} ❤️ merci beaucoup pour ta confiance. Si tu as besoin de quelque chose, bienvenue à tout moment`, cancelled:(n)=>`D’accord ${W}, ta commande est annulée. Désolée, si tu changes d’avis bienvenue à tout moment ❤️`, priceList:`Nous avons ${W} 😍:\nAgrandisseur d’écran - 69 dh\nLivraison gratuite partout` }
    };
    let Lc = L[lang] || L.la;

    if (normText.includes('وصلاتني') || normText.includes('وصلات') || normText.includes('وصلني') || normText.includes('وصلت') || normText.includes('جاتني') || normText.includes('recu') || normText.includes('arrive')) { await updateSheetStatus(user.phone || id, user.name, 'وصلاتها - بصحتها'); user.ordered = false; saveUsers(); await reply(Lc.delivered(user.name)); return; }
    if (normText.includes('مبقيتش بغيت') || normText.includes('مبغيت') || normText.includes('مبغاتهاش') || normText.includes('مبغيتاش') || normText.includes('ما بغيت') || normText.includes('حيدها') || normText.includes('لغي') || normText.includes('كنسلي') || normText.includes('annuler')) { await updateSheetStatus(user.phone || id, user.name, 'مبغاتهاش - ملغية'); user.ordered = false; user.product = null; user.waitingInfo = false; saveUsers(); await reply(Lc.cancelled(user.name)); return; }
    if (['اك','ok','واخا','صافي','مزيان','اه','اييه','oui','daccord','okay','تمام','وخا'].includes(normText)) { await reply(Lc.ack(user.name)); saveUsers(); return; }
    if (normText.includes('سلام') || normText.includes('slm') || normText.includes('salam') || normText.includes('bonjour') || normText.includes('salut') || normText.includes('hi') || normText.includes('hello')) { if (user.name) { await reply(Lc.salamBack(user.name)); } else { await reply(Lc.salam); } saveUsers(); return; }
    if (normText.includes('شكرا') || normText.includes('chokran') || normText.includes('merci')) { await reply(Lc.bye); saveUsers(); return; }
    if (normText.includes('بغيت') || normText.includes('bghit') || normText.includes('je veux') || normText.includes('نكمندي') || normText.includes('commander') || normText.includes('كمندي') || normText.includes('مكبر') || normText.includes('شاشة') || normText.includes('ecran') || normText.includes('mokabir')) { user.product = 'مكبر الشاشة'; user.waitingInfo = true; await reply(Lc.askInfo('مكبر الشاشة', 69)); saveUsers(); return; }
    if (normText.includes('ثمن') || normText.includes('شحال') || normText.includes('taman') || normText.includes('chhal') || normText.includes('prix') || normText.includes('combien') || normText.includes('عند') || normText.includes('كتبيعو') || normText.includes('شنو')) { await reply(Lc.priceList); return; }
    if (normText.includes('توصيل') || normText.includes('tawsil') || normText.includes('livraison')) { await reply(lang==='fr' ? 'La livraison est gratuite partout' : lang==='ar' ? 'التوصيل فابور لجميع المدن' : 'tawsil fabour ljami3 lmodon'); return; }
    if (user.waitingInfo && user.product) {
      let phoneMatch = rawText.match(/(\+212|0)[\s\-]?[6-7][\s\-]?\d{2}[\s\-]?\d{2}[\s\-]?\d{2}[\s\-]?\d{2}/);
      let phone = phoneMatch ? phoneMatch[0] : null;
      if (phone && rawText.length > 15) {
        let t = rawText.replace(phone, '').replace(/نمرتي|نمرة|رقم|هاتف|num|numero|tel/gi, '').trim();
        t = t.replace(/[,،.]/g, ' ').replace(/\s+/g, ' ').trim();
        let words = t.split(' ').filter(w=>w);
        let name = 'غير محدد'; let city = 'غير محدد';
        if (words.length >= 2) { name = words.slice(0, 2).join(' '); city = words.slice(2).join(' ') || 'غير محدد'; } else if (words.length === 1) { name = words[0]; }
        user.name = name; user.city = city; user.phone = phone; user.ordered = true; user.waitingInfo = false;
        let gName = detectGenderFromName(name); if (gName) user.gender = gName;
        saveUsers();
        await saveToSheet({ name, city, phone, product: user.product, price: 69 }, 'جديدة');
        let cm = Lc.confirm(name, city, phone, user.product, 69);
        await reply(cm); return;
      } else {
        await reply(lang==='fr' ? 'D’accord. Envoie-moi ton nom, ta ville et ton numéro, exemple: Fatima Zahra, Fès Bensouda, 0775123456' : lang==='ar' ? 'واخا، صيفطي ليا سميتك و المدينة و النمرة ديالك فميساج واحد، مثال: فاطمة الزهراء، فاس بنسودة، 0775123456' : 'wakha, sifti liya smiytek w lmdina w nmra dyalk f msg wa7ed');
        return;
      }
    }
    let aiReply = await askAI(rawText, lang, gender); if (aiReply) { await reply(aiReply); return; }
    await reply(Lc.salam);
  } catch(err){ console.log('خطأ:', err); }
}

async function startBot() {
  const { state, saveCreds } = await useMultiFileAuthState('auth_info');
  sock = makeWASocket({ auth: state, logger: pino({ level: 'silent' }), printQRInTerminal: false, browser: ['Brund Bot', 'Chrome', '1.0'] });
  sock.ev.on('creds.update', saveCreds);
  sock.ev.on('connection.update', (update) => {
    const { connection, lastDisconnect, qr } = update;
    if (qr) { lastQR = qr; console.log('QR جديد - سكانيه'); }
    if (connection === 'close') { isReady = false; const shouldReconnect = lastDisconnect?.error?.output?.statusCode !== DisconnectReason.loggedOut; console.log('تقطع الاتصال، كنعاود نربط...', shouldReconnect); if (shouldReconnect) startBot(); else { if (fs.existsSync('auth_info')) fs.rmSync('auth_info', { recursive: true, force: true }); startBot(); } }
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
