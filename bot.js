const { default: makeWASocket, useMultiFileAuthState, DisconnectReason } = require('@whiskeysockets/baileys');
const express = require('express');
const app = express();

const PORT = process.env.SERVER_PORT || process.env.PORT || 3000;
const phoneNumber = "212606324522";

app.get('/', (req, res) => {
    res.send('الروبوت خدام دابا ✅');
});

app.listen(PORT, () => {
    console.log(`السيرفر خدام على ${PORT}`);
});

async function startBot() {
    const { state, saveCreds } = await useMultiFileAuthState('auth_info');
    
    const sock = makeWASocket({
        auth: state,
        printQRInTerminal: false,
    });

    sock.ev.on('creds.update', saveCreds);

    // إلا ما كانش مربوط، طلب كود 8 الأرقام
    if (!sock.authState.creds.registered) {
        try {
            const code = await sock.requestPairingCode(phoneNumber);
            console.log("الكود ديالك هو:", code);
            console.log("سيري لواتساب > الاجهزة المرتبطة > ربط برقم الهاتف و دخلي هاد الكود");
        } catch (e) {
            console.log("خطأ في الكود:", e.message);
        }
    }

    sock.ev.on('connection.update', (update) => {
        const { connection, lastDisconnect } = update;
        console.log("الحالة:", connection);

        if (connection === 'close') {
            const shouldReconnect = lastDisconnect?.error?.output?.statusCode !== DisconnectReason.loggedOut;
            console.log("تقطع الاتصال، غادي نعاود نحاول...");
            if (shouldReconnect) {
                startBot();
            }
        } else if (connection === 'open') {
            console.log("الروبوت خدام دابا ✅ و تربط بنجاح");
        }
    });

    sock.ev.on('messages.upsert', async ({ messages }) => {
        const msg = messages[0];
        if (!msg.message || msg.key.fromMe) return;
        const text = msg.message.conversation || msg.message.extendedTextMessage?.text || "";
        console.log("وصل ميساج:", text);

        if (text.toLowerCase() === "سلام" || text.toLowerCase() === "salam") {
            await sock.sendMessage(msg.key.remoteJid, { text: "وعليكم السلام، الروبوت خدام ✅" });
        }
    });
}

startBot();
