const { default: makeWASocket, useMultiFileAuthState, DisconnectReason } = require('@whiskeysockets/baileys');
const express = require('express');
const qrcode = require('qrcode');
const pino = require('pino');
const fs = require('fs');

const app = express();
const PORT = process.env.SERVER_PORT || process.env.PORT || 3000;

let qrCodeData = '';
let isConnected = false;

async function startBot() {
    const { state, saveCreds } = await useMultiFileAuthState('auth_info');

    const sock = makeWASocket({
        auth: state,
        logger: pino({ level: 'silent' }),
        printQRInTerminal: false,
        browser: ['Bot', 'Chrome', '1.0'],
    });

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('connection.update', (update) => {
        const { connection, lastDisconnect, qr } = update;

        if (qr) {
            qrCodeData = qr;
            console.log('QR جديد - سكانيه');
        }

        if (connection === 'close') {
            isConnected = false;
            const shouldReconnect = lastDisconnect?.error?.output?.statusCode !== DisconnectReason.loggedOut;
            console.log('تقطع الاتصال، كنعاود نربط...', shouldReconnect);
            if (shouldReconnect) {
                startBot();
            } else {
                console.log('تسجلاتي الخروج - مسح auth و عاود سكاني');
                if (fs.existsSync('auth_info')) {
                    fs.rmSync('auth_info', { recursive: true, force: true });
                }
                startBot();
            }
        }

        if (connection === 'open') {
            isConnected = true;
            qrCodeData = '';
            console.log('✅ تم الربط بنجاح! البوت خدام');
        }
    });

    sock.ev.on('messages.upsert', async ({ messages }) => {
        for (const m of messages) {
            if (!m.message || m.key.fromMe) continue;
            const from = m.key.remoteJid;
            const text = m.message.conversation || m.message.extendedTextMessage?.text || '';
            console.log('رسالة من', from, ':', text);

            if (text.toLowerCase() === 'سلام' || text.toLowerCase() === 'salam') {
                await sock.sendMessage(from, { text: 'وعليكم السلام! أنا خدام ✅' });
            }
        }
    });
}

app.get('/', async (req, res) => {
    if (isConnected) {
        return res.send('<h1 style="text-align:center;font-family:sans-serif">✅ البوت مربوط و خدام!</h1><p style="text-align:center">ما تسدش هاد الصفحة، البوت خدام</p>');
    }
    if (!qrCodeData) {
        return res.send('<h1 style="text-align:center;font-family:sans-serif">⏳ كنوجد QR... عاود رفرشي الصفحة</h1><script>setTimeout(()=>location.reload(),3000)</script>');
    }
    try {
        const qrImage = await qrcode.toDataURL(qrCodeData);
        res.send(`<div style="text-align:center;font-family:sans-serif"><h1>سكاني هاد QR بواتساب</h1><p>واتساب > الأجهزة المرتبطة > ربط جهاز</p><img src="${qrImage}" style="width:300px;height:300px"><p>إلا ما بانش، عاود رفرشي</p><script>setTimeout(()=>location.reload(),20000)</script></div>`);
    } catch (e) {
        res.send('خطأ في QR، عاود رفرشي');
    }
});

app.listen(PORT, '0.0.0.0', () => {
    console.log(`QR خدامة على ${PORT}`);
    startBot();
});
