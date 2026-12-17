const { default: makeWASocket, useMultiFileAuthState, DisconnectReason } = require('@whiskeysockets/baileys');
const Groq = require('groq-sdk');
const fetch = require('node-fetch');

const groq = new Groq({ apiKey: 'حطي هنا مفتاح Groq ديالك' });

const SHEET_WEBHOOK_URL = 'https://script.google.com/macros/s/AKfycbzCCMHHdBU2JTBXSLysuJlFVnxzzEexoEZUnwtkkv3zG8GPShE0sos4YNiq9HWOnHH6Jw/exec';

const PRODUCT = { name: 'مكبر الشاشة', price: 69 };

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
      price: String(order.price || 69),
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

    if (order.step === 'start') {
      reply = `مرحبا بيك في BOUTIQUE 2 ❤️\n\nعندنا: مكبر الشاشة ب 69 درهم و التوصيل فابور\n\nواش باغي تكموندي؟ كتب "اه"`;
      order.step = 'confirm';
    } else if (order.step === 'confirm') {
      order.product = PRODUCT.name;
      order.price = PRODUCT.price;
      order.qty = 1;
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
      reply = `واخا زين ❤️ الكموند ديالك هي: ${order.product} ب ${order.price} درهم و التوصيل فابور\nالاسم: ${order.name}\nالمدينة: ${order.city}\nغادي نعيطو ليك باش نأكدوها. شكرا`;
      await sendToSheet(order);
      delete orders[from];
    }

    if (reply) {
      await sock.sendMessage(from, { text: reply });
    }
  });
}

startBot();
