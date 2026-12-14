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
  if (isReady) return res.send('<h1 style="text-align:center;font-family:sans-serif">✅ البوت مربوط و خدام!</h1>');
  if (!lastQR) return res.send('<h1 style="text-align:center">⏳ كنوجد QR... عاود رفرشي</h1><script>setTimeout(()=>location.reload(),3000)</script>');
  const img = await qrcode.toDataURL(lastQR);
  res.send(`<div style="text-align:center;font-family:sans-serif"><h1>سكاني هاد QR بواتساب</h1><p>واتساب > الأجهزة المرتبطة > ربط جهاز</p><img src="${img}" style="width:300px;height:300px"><script>setTimeout(()=>location.reload(),20000)</script></div>`);
});
app.listen(PORT, '0.0.0.0', () => console.log(`QR خدامة على ${PORT}`));

const SHEET_WEBHOOK_URL = 'حطي هنا الليان ديال Sheets';
const groq = new Groq({ apiKey: 'حطي هنا المفتاح الجديد ديال Groq' });

const PRODUCTS = {
    'مشطة حرارية': 150,
    'بلاك مزيان': 130,
    'بلاك عادي': 50,
    'باك ديال المكياج فيه 30 بياسة': 200,
    'باك مكياج 15 بياسة': 100,
    'باك مكياج + بلاك': 250
};

let users = new Map();
try {
    if (fs.existsSync('users.json')) {
        let saved = JSON.parse(fs.readFileSync('users.json','utf8'));
        users = new Map(Object.entries(saved));
    }
} catch(e){}
function saveUsers() { try { fs.writeFileSync('users.json', JSON.stringify(Object.fromEntries(users), null, 2)); } catch(e){} }

const MALE_NAMES = ['محمد','احمد','يوسف','عمر','علي','كريم','سعيد','حسن','ابراهيم','خالد','عبد','سفيان','ايوب','انس','مهدي','ريان','امين','وليد','حمزة','ياسين','عادل','طارق','نبيل','رضا','عزيز'];
const FEMALE_NAMES = ['فاطمة','مريم','سارة','خديجة','زينب','سلمى','هاجر','ايمان','نور','امينة','سعاد','حياة','ريم','دنيا','خديجة','شيماء','فاطمة الزهراء','ياسمين','اية','هبة','كوثر','سكينة','نادية'];

function detectGenderFromName(name) {
    if (!name) return null;
    let first = name.split(' ')[0];
    if (MALE_NAMES.includes(first)) return 'male';
    if (FEMALE_NAMES.includes(first)) return 'female';
    return null;
}
function detectGenderFromText(normText) {
    if (normText.includes('خويا') || normText.includes('انا دري') || normText.includes('انا ولد') || normText.includes('انا راجل') || normText.includes('ana deri') || normText.includes('ana weld')) return 'male';
    if (normText.includes('اختي') || normText.includes('ختي') || normText.includes('انا بنت') || normText.includes('ana bent')) return 'female';
    return null;
}
function wordFor(gender, lang) {
    if (lang === 'fr') return gender === 'male' ? 'mon frère' : 'ma soeur';
    if (lang === 'la') return gender === 'male' ? 'khuya' : 'zin';
    return gender === 'male' ? 'خويا' : 'زين';
}
function normalize(text) {
    return text.toLowerCase()
        .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .replace(/[أإآ]/g, 'ا')
        .replace(/ة/g, 'ه')
        .replace(/ط/g, 'ك')
        .replace(/[^a-z0-9\u0600-\u06FF\s]/g, ' ')
        .replace(/\s+/g, ' ').trim();
}
function isArabic(t){ return /[\u0600-\u06FF]/.test(t); }
function detectLang(raw, norm){
    const fr = ['bonjour','salut','je veux','commander','prix','livraison','produit','merci','combien','disponible','pack','recu','annuler'];
    if (fr.some(w=>norm.includes(w))) return 'fr';
    if (isArabic(raw)) return 'ar';
    return 'la';
}
function detectProduct(norm){
    if (norm.includes('130')) return 'بلاك مزيان';
    if (norm.includes('150')) return 'مشطة حرارية';
    if (norm.includes('250')) return 'باك مكياج + بلاك';
    if (norm.includes('200')) return 'باك ديال المكياج فيه 30 بياسة';
    if (norm.includes('100')) return 'باك مكياج 15 بياسة';
    if (norm.includes('50')) return 'بلاك عادي';
    if (norm.includes('mchta') || norm.includes('mechta') || norm.includes('مشطه') || norm.includes('مشطة') || norm.includes('brosse') || norm.includes('lisseur')) return 'مشطة حرارية';
    if (norm.includes('بلاك مزيان') || norm.includes('black mzyan')) return 'بلاك مزيان';
    if ((norm.includes('مكياج') || norm.includes('makeup') || norm.includes('maquillage') || norm.includes('makyaj')) && (norm.includes('بلاك') || norm.includes('black'))) return 'باك مكياج + بلاك';
    if (norm.includes('30') && (norm.includes('مكياج') || norm.includes('makeup') || norm.includes('باك') || norm.includes('pack'))) return 'باك ديال المكياج فيه 30 بياسة';
    if (norm.includes('15') && (norm.includes('مكياج') || norm.includes('makeup') || norm.includes('باك') || norm.includes('pack'))) return 'باك مكياج 15 بياسة';
    if ((norm.includes('باك') || norm.includes('pack') || norm.includes('bak')) && (norm.includes('مكياج') || norm.includes('makeup'))) return 'NEED_CHOICE';
    if (norm.includes('بلاك عادي') || norm.includes('black 3adi')) return 'بلاك عادي';
    if (norm.includes('بلاك') || norm.includes('black')) return 'NEED_BLACK_CHOICE';
    return null;
}
async function saveToSheet(order, status = 'جديدة'){
    const data = { 'السمية': order.name, 'المدينة + العنوان': order.city, 'النمرة': order.phone, 'البرودوي': order.product, 'الثمن': order.price + ' درهم', 'التاريخ': new Date().toLocaleDateString('en-GB'), 'الحالة': status };
    try {
        let all = [];
        if (fs.existsSync('orders.json')) all = JSON.parse(fs.readFileSync('orders.json','utf8'));
        all.push({...data, time: new Date().toISOString()});
        fs.writeFileSync('orders.json', JSON.stringify(all,null,2));
    } catch(e){}
    try {
        if (!SHEET_WEBHOOK_URL || SHEET_WEBHOOK_URL.includes('حطي هنا')) return;
        await fetch(SHEET_WEBHOOK_URL, { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(data) });
    } catch(e){}
}
async function updateSheetStatus(phone, name, newStatus){
    try {
        if (fs.existsSync('orders.json')) {
            let all = JSON.parse(fs.readFileSync('orders.json','utf8'));
            for (let o of all) { if (o['النمرة'] === phone) o['الحالة'] = newStatus; }
            fs.writeFileSync('orders.json', JSON.stringify(all,null,2));
        }
    } catch(e){}
    try {
        if (!SHEET_WEBHOOK_URL || SHEET_WEBHOOK_URL.includes('حطي هنا')) return;
        await fetch(SHEET_WEBHOOK_URL, {
            method:'POST',
            headers:{'Content-Type':'application/json'},
            body: JSON.stringify({ action: 'update', 'النمرة': phone, 'السمية': name, 'الحالة': newStatus })
        });
    } catch(e){}
}
async function askAI(userText, lang, gender){
    try{
        const w = wordFor(gender, lang);
        const inst = lang==='fr' ? `Réponds en français, poliment. Si c'est un garçon dis mon frère, si c'est une fille dis zin mais jamais zin dyali.` : `جاوب بالدارجة، بأدب. قول زين بلا ديالي للبنت، و قول خويا للدري. ممنوع تقول زين ديالي.`;
        const chat = await groq.chat.completions.create({
            model: 'llama-3.3-70b-versatile',
            messages: [
                { role:'system', content: `${inst} كتبيعي: مشطة حرارية 150dh, بلاك مزيان 130dh, بلاك عادي 50dh, باك مكياج 30 بياسة 200dh, باك 15 بياسة 100dh, باك مكياج + بلاك 250dh. التوصيل فابور. نادي عليه بـ ${w}.` },
                { role:'user', content: userText }
            ],
            temperature: 0.7, max_tokens: 200
        });
        return chat.choices[0].message.content;
    }catch(e){ return null; }
}

async function handleMessage(from, rawText, reply) {
    try{
        if(!rawText) return;
        let normText = normalize(rawText);
        let lang = detectLang(rawText, normText);
        let id = from;
        if(!users.has(id)) users.set(id,{product:null, waitingInfo:false, name:null, ordered:false, lastProduct:null, phone:null, gender:null});
        let user = users.get(id);
        let gFromText = detectGenderFromText(normText);
        if (gFromText) { user.gender = gFromText; saveUsers(); }
        let gender = user.gender || 'female';
        let W = wordFor(gender, lang);
        const R = {
            ar: {
                salam:`السلام عليكم، مرحبا بك في Trumi Night Confessions. ماذا تريد ${W}؟`,
                salamBack:(n)=>`السلام عليكم ${n}، مرحبا بك مجددا. هل تريد شيئا ${W}؟`,
                askProduct:`ما هو المنتج الذي أعجبك ${W}؟`,
                askMakeupChoice:`هل تريد باك 200 درهم (30 قطعة) أم باك 100 درهم (15 قطعة)؟ والتوصيل مجاني`,
                askBlackChoice:`هل تريد بلاك مزيان ب 130 درهم أم بلاك عادي ب 50 درهم؟`,
                askInfo:(p,pr)=>`حسنا ${W}، تفضل. ${p} ب ${pr} درهم والتوصيل مجاني. المرجو إرسال الاسم والمدينة ورقم الهاتف`,
                confirm:(n,c,ph,p,pr)=>`حسنا ${W}، طلبك هو: ${n}، ${c}، الرقم ${ph}، ${p} ب ${pr} درهم والتوصيل مجاني. سوف نتصل بك لتأكيد الطلب. شكرا لك`,
                bye:'مرحبا بك في أي وقت. شكرا لك',
                ack:(n)=>`حسنا ${W}، مرحبا بك. تم تسجيل طلبك، سوف نتصل بك للتأكيد. هل تريد شيئا آخر؟`,
                delivered:(n)=>`بصحتك ${W}، الله يبارك فيك. شكرا لثقتك، إذا احتجت أي شيء مرحبا بك في أي وقت`,
                cancelled:(n)=>`حسنا ${W}، تم إلغاء الطلب. نعتذر منك، إذا غيرت رأيك مرحبا بك في أي وقت`,
                priceList:'لدينا:\nمشطة حرارية 150 درهم\nبلاك مزيان 130 درهم\nبلاك عادي 50 درهم\nباك مكياج 30 قطعة 200 درهم\nباك مكياج 15 قطعة 100 درهم\nباك مكياج + بلاك 250 درهم\nوالتوصيل مجاني لجميع المدن'
            },
            la: {
                salam:`slm, mrhba bik f Trumi Night Confessions. chnu bghiti ${W}?`,
                salamBack:(n)=>`slm ${n}, mrhba bik 3awtani. wach bghiti chi haja ${W}?`,
                askProduct:`chnu huwa l produit li 3jbek ${W}?`,
                askMakeupChoice:'wach bghiti dyal 200 dh (30 piece) wla dyal 100 dh (15 piece)? w tawsil fabour',
                askBlackChoice:'wach bghiti black mzyan b 130 dh wla black 3adi b 50 dh?',
                askInfo:(p,pr)=>`wakha ${W}, tfadli. ${p} b ${pr} dh w tawsil fabour. sifti liya smiytek w lmdina w nmra dyalk`,
                confirm:(n,c,ph,p,pr)=>`wakha ${W}, l commande dyalk hiya: ${n}, ${c}, nmra ${ph}, ${p} b ${pr} dh w tawsil fabour. ghadi n3ayto lik bach n2akdo. chokran lik`,
                bye:'mrhba bik f ay wa9t. chokran lik',
                ack:(n)=>`wakha ${W}, mrhba bik. safi l commande tsejlat, ghadi n3ayto lik bach n2akdo. bghiti chi haja akhra?`,
                delivered:(n)=>`bse7tek ${W}, lah ybarek fik. chokran 3la ti9tek, ila 7tajiti chi haja mrhba bik f ay wa9t`,
                cancelled:(n)=>`wakha ${W}, safi 7yednaha lik. sm7i lina, ila bedelti rayek mrhba bik f ay wa9t`,
                priceList:'3ndna:\nmechta harariya 150 dh\nblack mzyan 130 dh\nblack 3adi 50 dh\npack makeup 30 piece 200 dh\npack makeup 15 piece 100 dh\npack makeup + black 250 dh\nw tawsil fabour ljami3 lmodon'
            },
            fr: {
                salam:`Bonjour, bienvenue chez Trumi Night Confessions. Que souhaitez-vous ${W}?`,
                salamBack:(n)=>`Bonjour ${n}, bienvenue à nouveau. Souhaitez-vous quelque chose ${W}?`,
                askProduct:`Quel produit vous a plu ${W}?`,
                askMakeupChoice:'Voulez-vous celui de 200 dh (30 pièces) ou celui de 100 dh (15 pièces)? La livraison est gratuite',
                askBlackChoice:'Voulez-vous le black mzyan à 130 dh ou le black 3adi à 50 dh?',
                askInfo:(p,pr)=>`D’accord ${W}. ${p} à ${pr} dh et livraison gratuite. Merci d’envoyer votre nom, votre ville et votre numéro`,
                confirm:(n,c,ph,p,pr)=>`D’accord ${W}, votre commande est: ${n}, ${c}, numéro ${ph}, ${p} à ${pr} dh et livraison gratuite. Nous allons vous appeler pour confirmer. Merci`,
                bye:'Bienvenue à tout moment. Merci',
                ack:(n)=>`D’accord ${W}, bienvenue. Votre commande est enregistrée, nous allons vous appeler pour confirmer. Souhaitez-vous autre chose?`,
                delivered:(n)=>`Bse7tek ${W}, merci beaucoup pour votre confiance. Si vous avez besoin de quelque chose, bienvenue à tout moment`,
                cancelled:(n)=>`D’accord ${W}, votre commande est annulée. Nous nous excusons, si vous changez d’avis bienvenue à tout moment`,
                priceList:'Nous avons:\nBrosse chauffante 150 dh\nBlack mzyan 130 dh\nBlack 3adi 50 dh\nPack makeup 30 pièces 200 dh\nPack makeup 15 pièces 100 dh\nPack makeup + black 250 dh\nEt livraison gratuite partout'
            }
        };
        let L = R[lang] || R.la;
        if (normText.includes('وصلاتني') || normText.includes('وصلات') || normText.includes('وصلني') || normText.includes('وصلت') || normText.includes('جاتني') || normText.includes('جات') || normText.includes('recu') || normText.includes('arrive')) {
            await updateSheetStatus(user.phone || id, user.name, 'وصلاتها - بصحتها');
            user.ordered = false; user.delivered = true; saveUsers();
            await reply(L.delivered(user.name)); return;
        }
        if (normText.includes('مبقيتش بغيت') || normText.includes('مبغيت') || normText.includes('مبغاتهاش') || normText.includes('مبغيتاش') || normText.includes('ما بغيت') || normText.includes('مابغيت') || normText.includes('حيدها') || normText.includes('حيديها') || normText.includes('لغي') || normText.includes('كنسلي') || normText.includes('annuler') || normText.includes('je ne veux plus')) {
            await updateSheetStatus(user.phone || id, user.name, 'مبغاتهاش - ملغية');
            user.ordered = false; user.product = null; user.waitingInfo = false; saveUsers();
            await reply(L.cancelled(user.name)); return;
        }
        if (['اك','ok','واخا','صافي','مزيان','اه','اييه','oui','daccord','okay','تمام','وخا'].includes(normText) || normText === 'اك' || normText.startsWith('اك ')) {
            await reply(L.ack(user.name)); saveUsers(); return;
        }
        if (normText.includes('سلام') || normText.includes('slm') || normText.includes('salam') || normText.includes('bonjour') || normText.includes('salut') || normText.includes('coucou') || normText.includes('hi') || normText.includes('hello')) {
            if (user.name) { await reply(L.salamBack(user.name)); } else { await reply(L.salam); }
            saveUsers(); return;
        }
        if (normText.includes('شكرا') || normText.includes('chokran') || normText.includes('merci')) { await reply(L.bye); saveUsers(); return; }
        if (normText.includes('بغيت') || normText.includes('bghit') || normText.includes('je veux')) {
            let foundOrder = detectProduct(normText);
            if (foundOrder === 'NEED_CHOICE') { await reply(L.askMakeupChoice); return; }
            if (foundOrder === 'NEED_BLACK_CHOICE') { await reply(L.askBlackChoice); return; }
            if (foundOrder) { user.product = foundOrder; user.waitingInfo = true; await reply(L.askInfo(foundOrder, PRODUCTS[foundOrder])); saveUsers(); return; }
            await reply(L.askProduct); return;
        }
        if (normText.includes('صيفط') || normText.includes('sift') || normText.includes('شنو') || normText.includes('chnu') || normText.includes('ثمن') || normText.includes('شحال') || normText.includes('taman') || normText.includes('chhal') || normText.includes('prix') || normText.includes('combien') || normText.includes('liste') || normText.includes('list') || normText.includes('عند')) {
            await reply(L.priceList); return;
        }
        let found = detectProduct(normText);
        if (found === 'NEED_CHOICE') { await reply(L.askMakeupChoice); return; }
        if (found === 'NEED_BLACK_CHOICE') { await reply(L.askBlackChoice); return; }
        if (found) { user.product = found; user.waitingInfo = true; await reply(L.askInfo(found, PRODUCTS[found])); saveUsers(); return; }
        if (normText.includes('توصيل') || normText.includes('tawsil') || normText.includes('livraison')) { await reply(lang==='fr' ? 'La livraison est gratuite partout' : lang==='ar' ? 'التوصيل مجاني لجميع المدن' : 'tawsil fabour ljami3 lmodon'); return; }
        if (normText.includes('تاني') || normText.includes('tani') || normText.includes('اخر') || normText.includes('akhor')) { await reply(L.askProduct); return; }
        if (user.waitingInfo && user.product) {
            let phoneMatch = rawText.match(/(\+212|0)[\s\-]?[6-7][\s\-]?\d{2}[\s\-]?\d{2}[\s\-]?\d{2}[\s\-]?\d{2}/);
            let phone = phoneMatch ? phoneMatch[0] : null;
            if (phone && rawText.length > 15) {
                let textWithoutPhone = rawText.replace(phone, '').replace(/نمرتي|نمرة|رقم|هاتف|num|numero|tel/gi, '').trim();
                textWithoutPhone = textWithoutPhone.replace(/[,،.]/g, ' ').replace(/\s+/g, ' ').trim();
                let words = textWithoutPhone.split(' ').filter(w=>w);
                let name = 'غير محدد';
                let city = 'غير محدد';
                if (words.length >= 2) { name = words.slice(0, 2).join(' '); city = words.slice(2).join(' ') || 'غير محدد'; }
                else if (words.length === 1) { name = words[0]; }
                user.name = name; user.city = city; user.phone = phone; user.ordered = true; user.lastProduct = user.product; user.waitingInfo = false;
                let gName = detectGenderFromName(name);
                if (gName) user.gender = gName;
                saveUsers();
                await saveToSheet({ name, city, phone, product: user.product, price: PRODUCTS[user.product] }, 'جديدة');
                let confirmMsg = L.confirm(name, city, phone, user.product, PRODUCTS[user.product]);
                if (user.gender === 'male') confirmMsg = confirmMsg.replace('زين', 'خويا');
                await reply(confirmMsg);
                return;
            } else {
                await reply(lang==='fr' ? 'D’accord. Merci d’envoyer votre nom, votre ville et votre numéro, exemple: Fatima Zahra, Fès Bensouda, 0775123456' : lang==='ar' ? 'حسنا، المرجو إرسال الاسم والمدينة ورقم الهاتف في رسالة واحدة، مثال: فاطمة الزهراء، فاس بنسودة، 0775123456' : 'wakha, sifti liya smiytek w lmdina w nmra dyalk f msg wa7ed');
                return;
            }
        }
        let aiReply = await askAI(rawText, lang, gender);
        if (aiReply) { await reply(aiReply); return; }
        await reply(L.salam);
    } catch(err){ console.log('خطأ:', err); }
}

async function startBot() {
    const { state, saveCreds } = await useMultiFileAuthState('auth_info');
    sock = makeWASocket({ auth: state, logger: pino({ level: 'silent' }), printQRInTerminal: false, browser: ['Trumi Bot', 'Chrome', '1.0'] });
    sock.ev.on('creds.update', saveCreds);
    sock.ev.on('connection.update', (update) => {
        const { connection, lastDisconnect, qr } = update;
        if (qr) { lastQR = qr; console.log('QR جديد - سكانيه'); }
        if (connection === 'close') {
            isReady = false;
            const shouldReconnect = lastDisconnect?.error?.output?.statusCode !== DisconnectReason.loggedOut;
            console.log('تقطع الاتصال، كنعاود نربط...', shouldReconnect);
            if (shouldReconnect) startBot();
            else {
                if (fs.existsSync('auth_info')) fs.rmSync('auth_info', { recursive: true, force: true });
                startBot();
            }
        }
        if (connection === 'open') { isReady = true; lastQR = ''; console.log('الروبوت خدام دابا ✅'); }
    });
    sock.ev.on('messages.upsert', async ({ messages }) => {
        for (const m of messages) {
            try {
                if (!m.message || m.key.fromMe) continue;
                if (m.key.remoteJid === 'status@broadcast') continue;
                const from = m.key.remoteJid;
                let rawText = m.message.conversation || m.message.extendedTextMessage?.text || '';
                if (m.message.audioMessage || m.message.pttMessage) {
                    try {
                        const stream = await downloadContentFromMessage(m.message.audioMessage || m.message.pttMessage, 'audio');
                        let chunks = [];
                        for await (const chunk of stream) chunks.push(chunk);
                        fs.writeFileSync('audio.ogg', Buffer.concat(chunks));
                        const tr = await groq.audio.transcriptions.create({ file: fs.createReadStream('audio.ogg'), model: 'whisper-large-v3', language: 'ar', response_format: 'text' });
                        rawText = tr;
                    } catch(e) {
                        await sock.sendMessage(from, { text: 'عذرا، لم أسمع جيدا، المرجو إعادة إرسال الرسالة الصوتية' });
                        continue;
                    }
                }
                if (!rawText) continue;
                await handleMessage(from, rawText.trim(), async (txt) => {
                    await sock.sendMessage(from, { text: txt });
                });
            } catch(e) { console.log('خطأ:', e); }
        }
    });
}
startBot();
