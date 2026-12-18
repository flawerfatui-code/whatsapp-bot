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
const SHEET = 'https://script.google.com/macros/s/AKfycbxHxzUKy4Ma2frx23aZ09PaHvqbEv5DaNeL0gpYuO2PzMkN7TQljtKHs1CWfSvcmTVmjQ/exec';

const PRODUCTS_BY_NUM = {
  '1': { name: 'مكبر الشاشة', price: 69, offer: true },
  '2': { name: 'RESPIRATIO', price: 69, offer: true },
  '3': { name: 'SUPPORT K007', price: 69, offer: true },
  '4': { name: 'SET CABLE', price: 69, offer: false },
  '5': { name: 'PRESSE ARGAUME', price: 149, offer: true },
  '6': { name: 'CAM 360', price: 129, offer: true },
};

function getProductsListText(){
  return `عندنا هاد البرودويات 😍:\n\n1. مكبر الشاشة - 69 درهم\n   🔥 عرض: خديتي جوج، التالت فابور، 3 بـ 130 درهم\n2. RESPIRATIO - 69 درهم\n   🔥 عرض: 2 بـ 99 درهم، 3 بـ 149 درهم\n3. SUPPORT K007 - 69 درهم\n   🔥 عرض: 2 بـ 99 درهم، 3 بـ 149 درهم\n4. SET CABLE - 69 درهم\n5. PRESSE ARGAUME - 149 درهم\n   🔥 عرض: 2 بـ 249 درهم\n6. CAM 360 - 129 درهم\n   🔥 عرض: 2 بـ 219 درهم\n\nالتوصيل فابور و كيوصل ف 24 ساعة\n\nشنو بغيتي؟ صيفط ليا الرقم ولا سميت البرودوي، مثلا: 1 ولا مكبر الشاشة`;
}

function findProduct(txt){
  let low = txt.toLowerCase();
  if(low.includes('مكبر') || low.includes('شاشة')) return { name: 'مكبر الشاشة', price: 69, offer: true };
  if(low.includes('respir')) return { name: 'RESPIRATIO', price: 69, offer: true };
  if(low.includes('support') || low.includes('k007')) return { name: 'SUPPORT K007', price: 69, offer: true };
  if(low.includes('cable') || low.includes('كابل')) return { name: 'SET CABLE', price: 69, offer: false };
  if(low.includes('presse') || low.includes('argaume') || low.includes('عصارة') || low.includes('ليمون')) return { name: 'PRESSE ARGAUME', price: 149, offer: true };
  if(low.includes('cam') || low.includes('360') || low.includes('كاميرا')) return { name: 'CAM 360', price: 129, offer: true };
  return null;
}

function calcPrice(product, qty){
  if(product.name === 'مكبر الشاشة'){
    let packs = Math.floor(qty / 3);
    let rest = qty % 3;
    return packs * 130 + rest * 69;
  }
  if(product.name === 'RESPIRATIO' || product.name === 'SUPPORT K007'){
    let packs3 = Math.floor(qty / 3);
    let rest = qty % 3;
    let total = packs3 * 149;
    if(rest === 2) total += 99;
    if(rest === 1) total += 69;
    return total;
  }
  if(product.name === 'CAM 360'){
    let packs2 = Math.floor(qty / 2);
    let rest = qty % 2;
    return packs2 * 219 + rest * 129;
  }
  if(product.name === 'PRESSE ARGAUME'){
    let packs2 = Math.floor(qty / 2);
    let rest = qty % 2;
    return packs2 * 249 + rest * 149;
  }
  return product.price * qty;
}

function getOfferText(product){
  if(product.name === 'مكبر الشاشة') return `🔥 عرض: خديتي جوج، التالت فابور، 3 بـ 130 درهم`;
  if(product.name === 'RESPIRATIO' || product.name === 'SUPPORT K007') return `🔥 عرض: 2 بـ 99 درهم، 3 بـ 149 درهم`;
  if(product.name === 'CAM 360') return `🔥 عرض: 2 بـ 219 درهم`;
  if(product.name === 'PRESSE ARGAUME') return `🔥 عرض: 2 بـ 249 درهم`;
  return ``;
}

let users = new Map();
function saveUsers(){ try{ fs.writeFileSync('users.json', JSON.stringify(Object.fromEntries(users))); }catch(e){} }
try{ if(fs.existsSync('users.json')) users = new Map(Object.entries(JSON.parse(fs.readFileSync('users.json','utf8')))); }catch(e){}

let processedIds = new Set();

async function saveToSheet(o, u){
  try{ 
    const res = await fetch(SHEET, { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ date: new Date().toLocaleString('en-GB'), name:o.name, city:o.city, phone:o.phone, product:o.product + (o.qty>1 ? ` (x${o.qty})` : ''), price:o.price+' درهم', status:'بانتظار التأكيد' }) });
    const txt = await res.text();
    console.log('✅ تسيفطات للشيت:', o.name, txt);
    try{ const j = JSON.parse(txt); if(j.row && u){ u.row = j.row; saveUsers(); } }catch(e){}
  }catch(e){ console.log('❌ خطأ ف التسجيل ف الشيت:', e); }
}
async function updateSheetStatus(row, status){
  try{ await fetch(SHEET, { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ action:'updateStatus', row, status }) }); }catch(e){}
}
async function updateStatusByPhone(phone, status){
  try{
    const res = await fetch(SHEET);
    const orders = await res.json();
    let cleanPhone = String(phone).replace(/[\s\-']/g,'').replace(/^\+/,'');
    if(cleanPhone.startsWith('0')) cleanPhone = cleanPhone.slice(1);
    for(let o of orders){
      let sheetPhone = String(o.phone).replace(/[\s\-']/g,'').replace(/^\+/,'');
      if(sheetPhone.startsWith('0')) sheetPhone = sheetPhone.slice(1);
      if(sheetPhone.startsWith('212')) sheetPhone = sheetPhone.slice(3);
      if(sheetPhone === cleanPhone){
        await updateSheetStatus(o.row, status);
        return o.row;
      }
    }
    await fetch(SHEET, { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ action:'updateByPhone', phone: phone, status }) });
  }catch(e){ console.log(e); }
}
function phoneToJid(phone){
  let p = String(phone).replace(/[\s\-']/g,'').replace(/^\+/,'');
  if(p.startsWith('212')) return p + '@s.whatsapp.net';
  if(p.startsWith('0')) p = '212' + p.slice(1);
  else if(p.length === 9 && /^[67]/.test(p)) p = '212' + p;
  else if(p.length === 10 && p.startsWith('0')) p = '212' + p.slice(1);
  return p + '@s.whatsapp.net';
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

  setInterval(async ()=>{
    if(!isReady) return;
    try{
      const res = await fetch(SHEET);
      const orders = await res.json();
      for(let o of orders){
        const jid = phoneToJid(o.phone);
        if(users.has(jid) && users.get(jid).confirmSent) continue;
        await sock.sendMessage(jid, { text: `سلام ${o.name} ❤️\n\nنتا كومونديتي: ${o.product} ب ${o.price}\nالمدينة: ${o.city}\n\nواش نأكدو ليك الكوموند ديالك؟\nجاوبني بـ *آه* باش نأكدوها، ولا *لا* باش نلغيها.` });
        users.set(jid, { step:'wait_confirm', name:o.name, city:o.city, phone:o.phone, row:o.row, confirmSent:true });
        saveUsers();
        await updateSheetStatus(o.row, 'صيفطنا ليه التأكيد');
      }
    }catch(e){ console.log('خطأ ف جلب الكوموندات:', e.message); }
  }, 30 * 1000);

  sock.ev.on('messages.upsert', async ({messages})=>{
    for(const m of messages){
      if(!m.message || m.key.fromMe) continue;
      if(processedIds.has(m.key.id)) continue;
      processedIds.add(m.key.id);
      if(processedIds.size > 500) processedIds.clear();

      const from=m.key.remoteJid;
      let txt=m.message.conversation || m.message.extendedTextMessage?.text || '';
      if(!txt) continue;
      txt=txt.trim();
      if(!users.has(from)) users.set(from,{step:'start',name:'',city:'',phone:'', product:null, qty:1});
      let u=users.get(from);
      const send=async(t)=>await sock.sendMessage(from,{text:t});
      let low=txt.toLowerCase();

      if(low.includes('شكرا') || low.includes('chokran') || low.includes('merci')){
        await send(`العفو ❤️ مرحبا بيك فأي وقت`);
        if(u.step === 'done' && !u.confirmSent){
          await send(`واش نأكدو ليك الكوموند ديالك؟ جاوبني بـ *آه* ولا *لا*`);
          u.step = 'wait_confirm'; saveUsers();
        }
        continue;
      }

      if(u.step==='wait_confirm'){
        if(low.includes('آه') || low.includes('اه') || low.includes('oui') || low.includes('واخا') || low.includes('أكد') || low.includes('اكد') || low.includes('yes') || low === 'ok'){
          if(u.row) await updateSheetStatus(u.row, 'مؤكدة ✅');
          else await updateStatusByPhone(u.phone, 'مؤكدة ✅');
          u.step='done'; u.confirmSent=true; saveUsers();
          await send(`شكرا ليك ❤️ الكوموند ديالك تأكدات، غادي توصلك ف 24 ساعة 🚚`);
          continue;
        }
        if(low.includes('لا') || low.includes('non') || low.includes('no') || low.includes('لغي') || low.includes('بلاش')){
          if(u.row) await updateSheetStatus(u.row, 'ملغية ❌');
          else await updateStatusByPhone(u.phone, 'ملغية ❌');
          u.step='done'; u.confirmSent=true; saveUsers();
          await send(`واخا، لغينا ليك الكوموند. شكرا ليك ❤️`);
          continue;
        }
        await send(`واش نأكدو ليك الكوموند؟ جاوبني بـ *آه* ولا *لا*`);
        continue;
      }

      if(low === 'سلام' || low === 'salam' || low === 'slm' || low === 'سلام عليكم' || low === 'salam alaykom' || low === 'hi' || low === 'bonjour' || low === 'hello' || low === 'cc' || low === 'مرحبا' || low === 'marhba'){
        if(u.step === 'start'){
          u.step = 'greeted'; saveUsers();
          await send(`وعليكم السلام ❤️ مرحبا بيك`);
          continue;
        }
        await send(`وعليكم السلام ❤️`);
        continue;
      }

      if(low.includes('عرض') || low.includes('offre') || low.includes('promo')){
        await send(`العروض اللي عندنا 🔥:\n\nمكبر الشاشة: 3 بـ 130 درهم\nRESPIRATIO: 2 بـ 99، 3 بـ 149\nSUPPORT K007: 2 بـ 99، 3 بـ 149\nCAM 360: 2 بـ 219\nPRESSE ARGAUME: 2 بـ 249\n\nواش بغيتي شي واحد منهم؟`);
        continue;
      }

      if(low.includes('بغيت نكوموندي') || low.includes('بغيت نكموندي') || low.includes('bghit ncommander') || low.includes('bghit nkomondi') || low.includes('شنو كتبيع') || low.includes('شنو كتبيعو') || low.includes('شنو عندكم') || low.includes('chno katbi3') || low.includes('chno 3endkom') || low.includes('شنو كاين') || low.includes('بغيت نشري') || low.includes('بغيت نطلب')){
        u.step='choose_product'; saveUsers();
        await send(getProductsListText());
        continue;
      }

      if((u.step === 'choose_product' || u.step === 'start' || u.step === 'greeted') && ['1','2','3','4','5','6'].includes(txt.trim())){
        let chosen = PRODUCTS_BY_NUM[txt.trim()];
        u.product = chosen;
        u.step = 'ask_qty'; saveUsers();
        let offerTxt = getOfferText(chosen);
        if(offerTxt) await send(`مزيان ❤️ خترتي ${chosen.name} بـ ${chosen.price} درهم\n\n${offerTxt}\n\nشحال بغيتي؟ قولي ليا العدد، مثلا: 1 ولا 2 ولا 3`);
        else await send(`مزيان ❤️ خترتي ${chosen.name} بـ ${chosen.price} درهم و التوصيل فابور\n\nشحال بغيتي؟ قولي ليا العدد، مثلا: 1 ولا 2`);
        continue;
      }

      let chosen = findProduct(txt);
      if(chosen && u.step !== 'ask_all' && u.step !== 'ask_qty'){
        u.product = chosen;
        u.step = 'ask_qty'; saveUsers();
        let offerTxt = getOfferText(chosen);
        if(offerTxt) await send(`مزيان ❤️ خترتي ${chosen.name} بـ ${chosen.price} درهم\n\n${offerTxt}\n\nشحال بغيتي؟ قولي ليا العدد، مثلا: 1 ولا 2 ولا 3`);
        else await send(`مزيان ❤️ خترتي ${chosen.name} بـ ${chosen.price} درهم و التوصيل فابور\n\nشحال بغيتي؟ قولي ليا العدد، مثلا: 1 ولا 2`);
        continue;
      }

      if(u.step==='ask_qty'){
        let num = parseInt(txt.match(/\d+/)?.[0] || '1');
        if(isNaN(num) || num < 1) num = 1;
        u.qty = num;
        let total = calcPrice(u.product, num);
        u.totalPrice = total;
        u.step='ask_all'; saveUsers();
        await send(`واخا ❤️\n\n${u.product.name} x ${num} = ${total} درهم\nالتوصيل فابور و كيوصل ف 24 ساعة\n\nدابا صيفط ليا فميساج واحد: سميتك، مدينتك، و نمرتك`);
        continue;
      }

      if(u.step==='ask_all'){
        let phoneMatch=txt.match(/(\+212|0)[\s\-]?[6-7][\s\-]?\d{2}[\s\-]?\d{2}[\s\-]?\d{2}[\s\-]?\d{2}/);
        if(!phoneMatch){ await send('عافاك، ما لقيتش النمرة ❤️\nعاود صيفط ليا فميساج واحد: سميتك، مدينتك، و نمرتك'); continue; }
        let phone=phoneMatch[0].replace(/[\s\-]/g,'');
        let rest=txt.replace(phoneMatch[0],' ').replace(/سميتي|اسمي|انا|في|من|نمرتي|رقمي|هاتفي/gi,' ').trim();
        // === الإصلاح الجديد: فرق السمية و المدينة ===
        let cityMap = {
          'ربط':'الرباط', 'رباط':'الرباط', 'الرباط':'الرباط',
          'كازا':'الدار البيضاء', 'دار البيضاء':'الدار البيضاء', 'الدار البيضاء':'الدار البيضاء',
          'فاس':'فاس', 'مراكش':'مراكش', 'طنجة':'طنجة', 'اكادير':'اكادير', 'أكادير':'اكادير',
          'مكناس':'مكناس', 'وجدة':'وجدة', 'القنيطرة':'القنيطرة', 'قنيطرة':'القنيطرة',
          'تطوان':'تطوان', 'الجديدة':'الجديدة', 'جديدة':'الجديدة',
          'اسفي':'اسفي', 'آسفي':'اسفي', 'سلا':'سلا', 'تمارة':'تمارة',
          'بني ملال':'بني ملال', 'الناظور':'الناظور', 'ناظور':'الناظور',
          'سطات':'سطات', 'برشيد':'برشيد', 'محمدية':'المحمدية', 'العيون':'العيون', 'خريبكة':'خريبكة'
        };
        let city=''; let namePart = rest;
        for(let c in cityMap){
          if(rest.toLowerCase().includes(c.toLowerCase())){
            city = cityMap[c];
            namePart = rest.replace(new RegExp(c,'gi'),' ');
            break;
          }
        }
        let name = namePart.replace(/\s+/g,' ').trim().split(' ').slice(0,2).join(' ');
        u.name=name; u.city=city; u.phone=phone; u.step='done'; saveUsers();
        saveToSheet({name, city, phone, product:u.product.name, qty:u.qty||1, price:u.totalPrice || u.product.price}, u);
        await send(`واخا ❤️ الكموند ديالك:\n\nالاسم: ${name}\nالمدينة: ${city}\nالنمرة: ${phone}\nالبرودوي: ${u.product.name} x ${u.qty||1} = ${u.totalPrice || u.product.price} درهم\nالتوصيل: فابور و غادي توصلك ف 24 ساعة 🚚\n\nشكرا ليك ❤️`);
        setTimeout(async ()=>{
          await send(`واش نأكدو ليك الكوموند ديالك؟ جاوبني بـ *آه* باش نأكدوها، ولا *لا* باش نلغيها.`);
          u.step='wait_confirm'; saveUsers();
        }, 3000);
        continue;
      }

      if(low.includes('ثمن')||low.includes('شحال')||low.includes('prix')||low.includes('chhal')||low.includes('بغيت')||low.includes('bghit')||low.includes('مهتم')||low.includes('commander')){
        u.step='choose_product'; saveUsers();
        await send(getProductsListText());
        continue;
      }
      try{
        const chat=await groq.chat.completions.create({ model:'llama-3.3-70b-versatile', messages:[{role:'system',content:'جاوب غير بالدارجة المغربية، قصيرة و زوينة. إلا قال سلام بوحدو، جاوب غير وعليكم السلام و ما تزيد والو. إلا قال شكرا، جاوب العفو. التوصيل فابور و كيوصل ف 24 ساعة. البرودويات و العروض: 1 مكبر الشاشة 69، عرض 3 بـ 130، 2 RESPIRATIO 69، عرض 2 بـ 99، 3 بـ 149، 3 SUPPORT K007 69، عرض 2 بـ 99، 3 بـ 149، 4 SET CABLE 69 بلا عرض، 5 PRESSE ARGAUME 149، عرض 2 بـ 249، 6 CAM 360 129، عرض 2 بـ 219. إلا صيفط رقم 1 حتى 6، راه كيعني البرودوي ديال داك الرقم. إلا مهتم، سولو شنو بغا و شحال بغا، و من بعد قولو يصيفط سميتو و مدينتو و نمرتو فميساج واحد. ما تقولش غادي نعيطو ليك.'},{role:'user',content:txt}], temperature:0.7, max_tokens:200 });
        await send(chat.choices[0].message.content);
      }catch(e){ await send('وعليكم السلام ❤️'); }
    }
  });
}
startBot();
