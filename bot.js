const { default: makeWASocket, useMultiFileAuthState, DisconnectReason } = require('@whiskeysockets/baileys');
const express = require('express');
const QRCode = require('qrcode');
const app = express();

const PORT = process.env.SERVER_PORT || process.env.PORT || 3000;
let lastQR = "";

app.get('/', (req, res) => {
    if (lastQR) {
        res.send(`
        <div style="text-align:center; font-family:Arial; margin-top:40px;">
            <h2>سكاني هاد QR دابا 📱</h2>
            <p>كيتبدل كل 15 ثانية، إلا ما دخلتيش اللول دخلي الثاني</p>
            <img src="${lastQR}" style="width:300px; height:300px;" />
            <script>setTimeout(()=>location.reload(), 15000);</script>
        </div>
        `);
    } else {
        res.send('<h2 style="text-align:center; margin-top:50px;">كنوجد QR... تسناي شوية و عاودي ريفريشي 🔄</h2><script>setTimeout(()=>location.reload(), 3000);</script>');
    }
});

app.listen(PORT, () => {
    console.log(`السيرفر خدام على ${PORT}`);
});

async function startBot() {
    const { state, saveCreds } = await useMultiFileAuthState('auth_info');
    
    const sock = makeWASocket({
        auth: state,
        printQRInTerminal: true,
    });

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('connection.update', async (update) => {
        const { connection, lastDisconnect, qr } = update;
        console.log("الحالة:", connection);

        if (qr) {
            console.log("جا QR جديد");
            lastQR = await QRCode.toDataURL(qr);
        }

        if (connection === 'close') {
            const shouldReconnect = lastDisconnect?.error?.output?.statusCode !== DisconnectReason.loggedOut;
            if (shouldReconnect) {
                startBot();
            }
        } else if (connection === 'open') {
            console.log("الروبوت خدام دابا ✅ و تربط بنجاح");
            lastQR = "";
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
