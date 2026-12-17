const { default: makeWASocket, useMultiFileAuthState, DisconnectReason } = require('@whiskeysockets/baileys');
const express = require('express');
const app = express();
const PORT = process.env.SERVER_PORT || process.env.PORT || 3000;
const phoneNumber = "212606324522";
app.get('/', (req, res) => res.send('خدام'));
app.listen(PORT, () => console.log(`السيرفر خدام على ${PORT}`));
async function startBot() {
    const { state, saveCreds } = await useMultiFileAuthState('auth_info');
    const sock = makeWASocket({ auth: state, printQRInTerminal: false });
    sock.ev.on('creds.update', saveCreds);
    if (!sock.authState.creds.registered) {
        try {
            const code = await sock.requestPairingCode(phoneNumber);
            console.log("الكود ديالك هو:", code);
        } catch(e) { console.log("خطأ:", e.message); }
    }
    sock.ev.on('connection.update', (update) => {
        const { connection, lastDisconnect } = update;
        console.log("الحالة:", connection);
        if (connection === 'close') {
            if (lastDisconnect?.error?.output?.statusCode !== DisconnectReason.loggedOut) startBot();
        } else if (connection === 'open') {
            console.log("الروبوت خدام دابا ✅ و تربط بنجاح");
        }
    });
}
startBot();
