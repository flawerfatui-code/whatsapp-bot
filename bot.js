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

// ===== هنا حطي ليان ديال Apps Script ديال Google Sheet =====
const SHEET_WEBHOOK_URL = 'حطي هنا ليان ديال Apps Script';
const groq = new Groq({ apiKey: 'حطي هنا المفتاح الجديد ديال Groq' });
const PRODUCTS = { 'مشطة حرارية': 150, 'بلاك مزيان': 130, 'بلاك عادي': 50, 'باك ديال المكياج فيه 30 بياسة': 200, 'باك مكياج 15 بياسة': 100, 'باك مكياج + بلاك': 250 };
let users = new Map();
try { if (fs.existsSync('users.json')) { let s = JSON.parse(fs.readFileSync('users.json','utf8')); users = new Map(Object.entries(s)); } } catch(e){}
function saveUsers() { try { fs.writeFileSync('users.json', JSON.stringify(Object.fromEntries(users), null, 2)); } catch(e){} }
const MALE_NAMES = ['محمد','احمد','يوسف','عمر','علي','كريم','سعيد','حسن','ابراهيم','خالد','عبد','سفيان','ايوب','انس','مهدي','ريان','امين','وليد','حمزة','ياسين','عادل','طارق','نبيل','رضا','عزيز'];
const FEMALE_NAMES = ['فاطمة','مريم','سارة','خديجة','زينب','سلمى','هاجر','ايمان','نور','امينة','سعاد','حياة','ريم','دنيا','شيماء','فاطمة الزهراء','ياسمين','اية','هبة','كوثر','سكينة','نادية'];
function detectGenderFromName(name) { if (!name) return null; let f = name.split(' ')[0]; if (MALE_NAMES.includes(f)) return 'male'; if (FEMALE_NAMES.includes(f)) return 'female'; return null; }
function detectGenderFromText(t) { if (t.includes('خويا') || t.includes('انا دري') || t.includes('انا ولد') || t.includes('انا راجل') || t.includes('ana deri') || t.includes('ana weld')) return 'male'; if (t.includes('اختي') || t.includes('ختي') || t.includes('انا بنت') || t.includes('ana bent')) return 'female'; return null; }
function wordFor(g, lang) { if (lang === 'fr') return g === 'male' ? 'mon frère' : 'ma soeur'; if (lang === 'la') return g === 'male' ? 'khuya' : 'zin'; return g === 'male' ? 'خويا' : 'زين'; }
function normalize(text) { return text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/[^a-z0-9\u0600-\u06FF\s]/g, ' ').replace(/\s+/g, ' ').trim(); }
function isArabic(t){ return /[\u0600-\u06FF]/.test(t); }
function detectLang(raw, norm){ const fr = ['bonjour','salut','je veux','commander','prix','livraison','produit','merci','combien','disponible','pack','recu','annuler']; if (fr.some(w=>norm.includes(w))) return 'fr'; if (isArabic(raw)) return 'ar'; return 'la'; }
function detectProduct(norm){
  if (norm.includes('باك') || norm.includes('bak') || norm.includes('pack')) { if (norm.includes('250') || norm.includes('بلاك') || norm.includes('black')) return 'باك مكياج + بلاك'; if (norm.includes('200') || norm.includes('30')) return 'باك ديال المكياج فيه 30 بياسة'; if (norm.includes('100') || norm.includes('15')) return 'باك مكياج 15 بياسة'; if (norm.includes('150') || norm.includes('130') || norm.includes('50')) return 'NEED_PACK_CLARIFY'; return 'NEED_CHOICE'; }
  if (norm.includes('مشطة') || norm.includes('مشطه') || norm.includes('مشكة') || norm.includes('mchta') || norm.includes('mechta') || norm.includes('brosse') || norm.includes('lisseur')) return 'مشطة حرارية';
  if (norm.includes('130')) return 'بلاك مزيان'; if (norm.includes('150')) return 'مشطة حرارية'; if (norm.includes('250')) return 'باك مكياج + بلاك'; if (norm.includes('200')) return 'باك ديال المكياج فيه 30 بياسة'; if (norm.includes('100')) return 'باك مكياج 15 بياسة'; if (norm.includes('50')) return 'بلاك عادي';
  if (norm.includes('بلاك مزيان') || norm.includes('black mzyan')) return 'بلاك مزيان';
  if ((norm.includes('مكياج') || norm.includes('makeup')) && (norm.includes('بلاك') || norm.includes('black'))) return 'باك مكياج + بلاك';
  if (norm.includes('بلاك عادي') || norm.includes('black 3adi')) return 'بلاك عادي';
  if (norm.includes('بلاك') || norm.includes('black')) return 'NEED_BLACK_CHOICE'; return null;
}

// ===== هادي هي البلاصة اللي تصححات باش ترتبط مع Google Sheet ديالك =====
async function saveToSheet(order, status = 'جديدة'){
  const data = {
    'Date': new Date().toLocaleDateString('en-GB'),
    'Nom Complet': order.name,
    'Ville': order.city,
    'Telephone': order.phone,
    'Produit': order.product,
    'Confirmation': status,
    'Note': order.price + ' درهم'
  };
  try { let all = []; if (fs.existsSync('orders.json')) all = JSON.parse(fs.readFileSync('orders.json','utf8')); all.push({...data, time: new Date().toISOString()}); fs.writeFileSync('orders.json', JSON.stringify(all,null,2)); } catch(e){}
  try { if (!SHEET_WEBHOOK_URL || SHEET_WEBHOOK_URL.includes('حطي هنا')) return; await fetch(SHEET_WEBHOOK_URL, { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(data) }); } catch(e){ console.log('Sheet error', e); }
}
async function updateSheetStatus(phone, name, newStatus){
  try { if (fs.existsSync('orders.json')) { let all = JSON.parse(fs.readFileSync('orders.json','utf8')); for (let o of all) { if (o['Telephone'] === phone) o['Confirmation'] = newStatus; } fs.writeFileSync('orders.json', JSON.stringify(all,null,2)); } } catch(e){}
  try { if (!SHEET_WEBHOOK_URL || SHEET_WEBHOOK_URL.includes('حطي هنا')) return; await fetch(SHEET_WEBHOOK_URL, { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ action: 'update', 'Telephone': phone, 'Nom Complet': name, 'Confirmation': newStatus }) }); } catch(e){}
}
async function askAI(userText, lang, gender){ try{ const w = wordFor(gender, lang); const inst = lang==='fr' ? `Réponds en français simple, poliment.` : `جاوب غير بالدارجة المغربية، بحال بنت مغربية كتهضر مع صاحبتها، بطريقة زوينة و حنينة و قصيرة. ممنوع تجاوب بالعربية الفصحى، ممنوع تقول المرجو و سوف و تفضل. قول زين بلا ديالي للبنت، و قول خويا للدري. ممنوع تقول زين ديالي.`; const chat = await groq.chat.completions.create({ model: 'llama-3.3-70b-versatile', messages: [ { role:'system', content: `${inst} كتبيعي: مشطة حرارية 150dh, بلاك مزيان 130dh, بلاك عادي 50dh, باك مكياج 30 بياسة 200dh, باك 15 بياسة 100dh, باك مكياج + بلاك 250dh. التوصيل فابور. نادي عليه بـ ${w}.` }, { role:'user', content: userText } ], temperature: 0.7, max_tokens: 200 }); return chat.choices[0].message.content; }catch(e){ return null; } }
async function handleMessage(from, rawText, reply) {
  try{
    if(!rawText) return; let normText = normalize(rawText); let lang = detectLang(rawText, normText); let id = from;
    if(!users.has(id)) users.set(id,{product:null, waitingInfo:false, name:null, ordered:false, lastProduct:null, phone:null, gender:null});
    let user = users.get(id); let gFromText = detectGenderFromText(normText); if (gFromText) { user.gender = gFromText; saveUsers(); }
    let gender = user.gender || 'female'; let W = wordFor(gender, lang);
    const R = {
      ar: { salam:`سلام ${W} ❤️ مرحبا بيك ف Trumi Night Confessions، شنو بغيتي؟`, salamBack:(n)=>`سلام ${n} ❤️ مرحبا بيك عاود تاني، شنو بغيتي ${W}؟`, askProduct:`شنو هو البرودوي اللي عجبك ${W}؟ 😍`, askMakeupChoice:`واخا ${W} 💕 واش بغيتي باك ديال 200 درهم (30 بياسة) ولا باك ديال 100 درهم (15 بياسة)؟ و التوصيل فابور`, askPackClarify:`واخا ${W} 💕 الباك ما كاينش ب 150، كاين غير باك 200 درهم (30 بياسة) و باك 100 درهم (15 بياسة) و باك + بلاك 250 درهم. و 150 راه ديال المشطة الحرارية. شنو بغيتي فيهم؟`, askBlackChoice:`واخا ${W}، واش بغيتي بلاك مزيان ب 130 درهم ولا بلاك عادي ب 50 درهم؟`, askInfo:(p,pr)=>`واخا ${W} 😍 ${p} ب ${pr} درهم و التوصيل فابور. صيفطي ليا سميتك و المدينة و النمرة ديالك`, confirm:(n,c,ph,p,pr)=>`واخا ${W} ❤️ الكموند ديالك هي: ${n}، ${c}، النمرة ${ph}، ${p} ب ${pr} درهم و التوصيل فابور. غادي نعيطو ليك باش نأكدوها. شكرا ليك`, bye:`مرحبا بيك فأي وقت ${W} ❤️ شكرا ليك`, ack:(n)=>`واخا ${W} ❤️ صافي الكموند تسجلات، غادي نعيطو ليك باش نأكدوها. بغيتي شي حاجة اخرى؟`, delivered:(n)=>`بصحتك ${W} ❤️ الله يبارك فيك. شكرا على الثقة ديالك، إلا احتاجيتي شي حاجة مرحبا بيك فأي وقت`, cancelled:(n)=>`واخا ${W}، صافي حيدناها ليك. سمحي لينا، إلا بدلتي رايك مرحبا بيك فأي وقت ❤️`, priceList:`عندنا ${W} 😍:\nمشطة حرارية 150 درهم\nبلاك مزيان 130 درهم\nبلاك عادي 50 درهم\nباك مكياج 30 بياسة 200 درهم\nباك مكياج 15 بياسة 100 درهم\nباك مكياج + بلاك 250 درهم\nو التوصيل فابور لجميع المدن` },
      la: { salam:`slm ${W} ❤️ mrhba bik f Trumi Night Confessions. chnu bghiti?`, salamBack:(n)=>`slm ${n} ❤️ mrhba bik 3awtani. chnu bghiti ${W}?`, askProduct:`chnu huwa l produit li 3jbek ${W}? 😍`, askMakeupChoice:`wakha ${W} 💕 wach bghiti dyal 200 dh (30 piece) wla dyal 100 dh (15 piece)? w tawsil fabour`, askPackClarify:`wakha ${W} 💕 l pack ma kaynch b 150, kayn ghir pack 200 dh (30 piece) w pack 100 dh (15 piece) w pack + black 250 dh. w 150 rah dyal l mechta l harariya. chnu bghiti fihom?`, askBlackChoice:`wakha ${W}, wach bghiti black mzyan b 130 dh wla black 3adi b 50 dh?`, askInfo:(p,pr)=>`wakha ${W} 😍 ${p} b ${pr} dh w tawsil fabour. sifti liya smiytek w lmdina w nmra dyalk`, confirm:(n,c,ph,p,pr)=>`wakha ${W} ❤️ l commande dyalk hiya: ${n}, ${c}, nmra ${ph}, ${p} b ${pr} dh w tawsil fabour. ghadi n3ayto lik bach n2akdo. chokran lik`, bye:`mrhba bik f ay wa9t ${W} ❤️ chokran lik`, ack:(n)=>`wakha ${W} ❤️ safi l commande tsejlat, ghadi n3ayto lik bach n2akdo. bghiti chi haja akhra?`, delivered:(n)=>`bse7tek ${W} ❤️ lah ybarek fik. chokran 3la ti9tek, ila 7tajiti chi haja mrhba bik f ay wa9t`, cancelled:(n)=>`wakha ${W}, safi 7yednaha lik. sm7i lina, ila bedelti rayek mrhba bik f ay wa9t ❤️`, priceList:`3ndna ${W} 😍:\nmechta harariya 150 dh\nblack mzyan 130 dh\nblack 3adi 50 dh\npack makeup 30 piece 200 dh\npack makeup 15 piece 100 dh\npack makeup + black 250 dh\nw tawsil fabour ljami3 lmodon` },
      fr: { salam:`Bonjour ${W} ❤️ bienvenue chez Trumi Night Confessions. Que souhaitez-vous?`, salamBack:(n)=>`Bonjour ${n} ❤️ bienvenue à nouveau. Souhaitez-vous quelque chose ${W}?`, askProduct:`Quel produit vous a plu ${W}? 😍`, askMakeupChoice:`D’accord ${W} 💕 Voulez-vous celui de 200 dh (30 pièces) ou celui de 100 dh (15 pièces)? La livraison est gratuite`, askPackClarify:`D’accord ${W} 💕 Le pack n’existe pas à 150, il y a pack 200 dh (30 pièces) et pack 100 dh (15 pièces) et pack + black 250 dh. 150 c’est la brosse chauffante. Tu veux lequel?`, askBlackChoice:`D’accord ${W}, voulez-vous le black mzyan à 130 dh ou le black 3adi à 50 dh?`, askInfo:(p,pr)=>`D’accord ${W} 😍 ${p} à ${pr} dh et livraison gratuite. Envoie-moi ton nom, ta ville et ton numéro`, confirm:(n,c,ph,p,pr)=>`D’accord ${W} ❤️ ta commande est: ${n}, ${c}, numéro ${ph}, ${p} à ${pr} dh et livraison gratuite. On va t’appeler pour confirmer. Merci`, bye:`Bienvenue à tout moment ${W} ❤️ Merci`, ack:(n)=>`D’accord ${W} ❤️ ta commande est enregistrée, on va t’appeler pour confirmer. Tu veux autre chose?`, delivered:(n)=>`Bse7tek ${W} ❤️ merci beaucoup pour ta confiance. Si tu as besoin de quelque chose, bienvenue à tout moment`, cancelled:(n)=>`D’accord ${W}, ta commande est annulée. Désolée, si tu changes d’avis bienvenue à tout moment ❤️`, priceList:`Nous avons ${W} 😍:\nBrosse chauffante 150 dh\nBlack mzyan 130 dh\nBlack 3adi 50 dh\nPack makeup 30 pièces 200 dh\nPack makeup 15 pièces 100 dh\nPack makeup + black 250 dh\nEt livraison gratuite partout` }
    };
    let L = R[lang] || R.la;
    if (normText.includes('وصلاتني') || normText.includes('وصلات') || normText.includes('وصلني') || normText.includes('وصلت') || normText.includes('جاتني') || normText.includes('جات') || normText.includes('recu') || normText.includes('arrive')) { await updateSheetStatus(user.phone || id, user.name, 'وصلاتها - بصحتها'); user.ordered = false; user.delivered = true; saveUsers(); await reply(L.delivered(user.name)); return; }
    if (normText.includes('مبقيتش بغيت') || normText.includes('مبغيت') || normText.includes('مبغاتهاش') || normText.includes('مبغيتاش') || normText.includes('ما بغيت') || normText.includes('مابغيت') || normText.includes('حيدها') || normText.includes('حيديها') || normText.includes('لغي') || normText.includes('كنسلي') || normText.includes('annuler') || normText.includes('je ne veux plus')) { await updateSheetStatus(user.phone || id, user.name, 'مبغاتهاش - ملغية'); user.ordered = false; user.product = null; user.waitingInfo = false; saveUsers(); await reply(L.cancelled(user.name)); return; }
    if (['اك','ok','واخا','صافي','مزيان','اه','اييه','oui','daccord','okay','تمام','وخا'].includes(normText) || normText === 'اك' || normText.startsWith('اك ')) { await reply(L.ack(user.name)); saveUsers(); return; }
    if (normText.includes('سلام') || normText.includes('slm') || normText.includes('salam') || normText.includes('bonjour') || normText.includes('salut') || normText.includes('coucou') || normText.includes('hi') || normText.includes('hello')) { if (user.name) { await reply(L.salamBack(user.name)); } else { await reply(L.salam); } saveUsers(); return; }
    if (normText.includes('شكرا') || normText.includes('chokran') || normText.includes('merci')) { await reply(L.bye); saveUsers(); return; }
    if (normText.includes('بغيت') || normText.includes('bghit') || normText.includes('je veux') || normText.includes('نكمندي') || normText.includes('نكوموندي') || normText.includes('commander') || normText.includes('كمندي')) { let f = detectProduct(normText); if (f === 'NEED_CHOICE') { await reply(L.askMakeupChoice); return; } if (f === 'NEED_PACK_CLARIFY') { await reply(L.askPackClarify); return; } if (f === 'NEED_BLACK_CHOICE') { await reply(L.askBlackChoice); return; } if (f) { user.product = f; user.waitingInfo = true; await reply(L.askInfo(f, PRODUCTS[f])); saveUsers(); return; } await reply(L.askProduct); return; }
    if (normText.includes('صيفط') || normText.includes('sift') || normText.includes('شنو') || normText.includes('chnu') || normText.includes('ثمن') || normText.includes('شحال') || normText.includes('taman') || normText.includes('chhal') || normText.includes('prix') || normText.includes('combien') || normText.includes('liste') || normText.includes('list') || normText.includes('عند') || normText.includes('كتبيعو') || normText.includes('كتبيع')) { await reply(L.priceList); return; }
    let found = detectProduct(normText); if (found === 'NEED_CHOICE') { await reply(L.askMakeupChoice); return; } if (found === 'NEED_PACK_CLARIFY') { await reply(L.askPackClarify); return; } if (found === 'NEED_BLACK_CHOICE') { await reply(L.askBlackChoice); return; } if (found) { user.product = found; user.waitingInfo = true; await reply(L.askInfo(found, PRODUCTS[found])); saveUsers(); return; }
    if (normText.includes('توصيل') || normText.includes('tawsil') || normText.includes('livraison')) { await reply(lang==='fr' ? 'La livraison est gratuite partout' : lang==='ar' ? 'التوصيل فابور لجميع المدن' : 'tawsil fabour ljami3 lmodon'); return; }
    if (normText.includes('تاني') || normText.includes('tani') || normText.includes('اخر') || normText.includes('akhor')) { await reply(L.askProduct); return; }
    if (user.waitingInfo && user.product) { let phoneMatch = rawText.match(/(\+212|0)[\s\-]?[6-7][\s\-]?\d{2}[\s\-]?\d{2}[\s\-]?\d{2}[\s\-]?\d{2}/); let phone = phoneMatch ? phoneMatch[0] : null; if (phone && rawText.length > 15) { let t = rawText.replace(phone, '').replace(/نمرتي|نمرة|رقم|هاتف|num|numero|tel/gi, '').trim(); t = t.replace(/[,،.]/g, ' ').replace(/\s+/g, ' ').trim(); let words = t.split(' ').filter(w=>w); let name = 'غير محدد'; let city = 'غير محدد'; if (words.length >= 2) { name = words.slice(0, 2).join(' '); city = words.slice(2).join(' ') || 'غير محدد'; } else if (words.length === 1) { name = words[0]; } user.name = name; user.city = city; user.phone = phone; user.ordered = true; user.lastProduct = user.product; user.waitingInfo = false; let gName = detectGenderFromName(name); if (gName) user.gender = gName; saveUsers(); await saveToSheet({ name, city, phone, product: user.product, price: PRODUCTS[user.product] }, 'جديدة'); let cm = L.confirm(name, city, phone, user.product, PRODUCTS[user.product]); if (user.gender === 'male') cm = cm.replace('زين', 'خويا'); await reply(cm); return; } else { await reply(lang==='fr' ? 'D’accord. Envoie-moi ton nom, ta ville et ton numéro, exemple: Fatima Zahra, Fès Bensouda, 0775123456' : lang==='ar' ? 'واخا، صيفطي ليا سميتك و المدينة و النمرة ديالك فميساج واحد، مثال: فاطمة الزهراء، فاس بنسودة، 0775123456' : 'wakha, sifti liya smiytek w lmdina w nmra dyalk f msg wa7ed'); return; } }
    let aiReply = await askAI(rawText, lang, gender); if (aiReply) { await reply(aiReply); return; } await reply(L.salam);
  } catch(err){ console.log('خطأ:', err); }
}
async function startBot() {
  const { state, saveCreds } = await useMultiFileAuthState('auth_info');
  sock = makeWASocket({ auth: state, logger: pino({ level: 'silent' }), printQRInTerminal: false, browser: ['Trumi Bot', 'Chrome', '1.0'] });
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
