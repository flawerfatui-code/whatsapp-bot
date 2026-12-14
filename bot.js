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
    // إلا قال باك، الأول نشوفو الباك، ماشي الثمن
    if (norm.includes('باك') || norm.includes('bak') || norm.includes('pack')) {
        if (norm.includes('250') || (norm.includes('بلاك') || norm.includes('black'))) return 'باك مكياج + بلاك';
        if (norm.includes('200') || norm.includes('30')) return 'باك ديال المكياج فيه 30 بياسة';
        if (norm.includes('100') || norm.includes('15')) return 'باك مكياج 15 بياسة';
        if (norm.includes('150') || norm.includes('130') || norm.includes('50')) return 'NEED_CHOICE';
        return 'NEED_CHOICE';
    }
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
        // ممنوع الفصحى - غير الدارجة
        const inst = lang==='fr' ? `Réponds en français simple, poliment. Si c'est un garçon dis mon frère, si c'est une fille dis ma soeur.` : `جاوب غير بالدارجة المغربية، بحال بنت مغربية كتهضر مع صاحبتها، بطريقة زوينة و حنينة و قصيرة. ممنوع تجاوب بالعربية الفصحى، ممنوع تقول المرجو و سوف و تفضل. قول زين بلا ديالي للبنت، و قول خويا للدري. ممنوع تقول زين ديالي.`;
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
                salam:`سلام ${W} ❤️ مرحبا بيك ف Trumi Night Confessions، شنو بغيتي؟`,
                salamBack:(n)=>`سلام ${n} ❤️ مرحبا بيك عاود تاني، شنو بغيتي ${W}؟`,
                askProduct:`شنو هو البرودوي اللي عجبك ${W}؟ 😍`,
                askMakeupChoice:`واخا ${W} 💕 واش بغيتي باك ديال 200 درهم (30 بياسة) ولا باك ديال 100 درهم (15 بياسة)؟ و التوصيل فابور`,
                askBlackChoice:`واخا ${W}، واش بغيتي بلاك مزيان ب 130 درهم ولا بلاك عادي ب 50 درهم؟`,
                askInfo:(p,pr)=>`واخا ${W} 😍 ${p} ب ${pr} درهم و التوصيل فابور. صيفطي ليا سميتك و المدينة و النمرة ديالك`,
                confirm:(n,c,ph,p,pr)=>`
