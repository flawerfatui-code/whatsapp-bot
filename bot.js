const { default: makeWASocket, useMultiFileAuthState, DisconnectReason } = require('@whiskeysockets/baileys');
const qrcode = require('qrcode-terminal');
const Groq = require('groq-sdk');
const fetch = require('node-fetch');

const groq = new Groq({ apiKey: 'حطي هنا مفتاح Groq ديالك' });

const SHEET_WEBHOOK_URL = 'https://script.google.com/macros/s/AKfycbxUt29l66SnFLe1Dy63gYgaRaNneRluJI6XDevKfI_UHkzgohDwRgWC4orTQwNri4LLQg/exec';

const products = [
  { id: 1, name: 'المنتج الأول', price: 169 },
  { id: 2, name: 'المنتج الثاني', price: 99 },
];

let orders = {};

async function sendToSheet(order) {
  try {
    const params = new URLSearchParams({
      id: order.id,
      name: order.name || '',
      phone: order.phone || '',
      city: order.city || '',
      address: order.address || '',
      product: order.product || '',
      qty: String(order.qty || 1),
      price: String(order.price || 0),
    });
    const url = SHEET_WEBHOOK_URL + '?' + params.toString();
    console.log('Sending to sheet:', url);
    const res = await fetch(url);
    const text = await res.text();
    console.log('Sheet response:', text);
  } catch (e) {
    console.log('Sheet error:', e.message);
  }
}

async function startBot() {
  const { state, saveCreds } = await useMultiFileAuthState('auth_info');
  const sock = makeWASocket({ auth: state, printQRInTerminal: true });

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', (update) => {
    const { connection, lastDisconnect } = update;
    if (connection === 'close') {
      const shouldReconnect = lastDisconnect?.error?.output?.statusCode !== DisconnectReason.loggedOut;
      console.log('Connection closed, reconnecting:', shouldReconnect);
      if (shouldReconnect) startBot();
    } else if (connection === 'open') {
      console.log('Bot connected!');
    }
  });

  sock.ev.on('messages.upsert', async ({ messages }) => {
    const msg = messages[0];
    if (!msg.message || msg.key.fromMe) return;
    const from = msg.key.remoteJid;
    const text = msg.message.conversation || msg.message.extendedTextMessage?.text || '';
    if (!text) return;

    if (!orders[from]) orders[from] = { step: 'start', id: Date.now().toString() };

    let order = orders[from];
    let reply = '';

    if (text.toLowerCase().includes('بغيت') || order.step === 'start') {
      reply = `مرحبا بيك في BOUTIQUE 2 ❤️\n\nعندنا:\n1 - المنتج الأول - 169 درهم\n2 - المنتج الثاني - 99 درهم\n\nشنو بغيتي تكموندي؟ كتب 1 ولا 2`;
      order.step = 'choose_product';
    } else if (order.step === 'choose_product') {
      const p = products[parseInt(text) - 1];
      if (!p) { reply = 'عافاك كتب 1 ولا 2'; }
      else {
        order.product = p.name;
        order.price = p.price;
        order.qty = 1;
        reply = `واخا، ختاريتي ${p.name} - ${p.price} درهم\nواش باغي تكمل الطلب ديالك؟ كتب "اه"`;
        order.step = 'confirm';
      }
    } else if (order.step === 'confirm') {
      reply = 'مزيان، عطيني الاسم الكامل ديالك';
      order.step = 'name';
    } else if (order.step === 'name') {
      order.name = text;
      reply = 'من أي مدينة نتا؟';
      order.step = 'city';
    } else if (order.step === 'city') {
      order.city = text;
      reply = 'عطيني العنوان ديالك بالضبط';
      order.step = 'address';
    } else if (order.step === 'address') {
      order.address = text;
      order.phone = from.split('@')[0];
      reply = `شكرا ${order.name} ❤️\nالطلب ديالك تسجل: ${order.product} - ${order.price} درهم\nالمدينة: ${order.city}\nالعنوان: ${order.address}\nغادي نتواصلو معاك للتأكيد.`;
      await sendToSheet(order);
      order.step = 'done';
      delete orders[from];
    }

    if (reply) {
      await sock.sendMessage(from, { text: reply });
    }
  });
}

startBot();
