const { default: makeWASocket, useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion } = require('@whiskeysockets/baileys');
const pino = require('pino');

const PHONE_NUMBER = '212606324522';
const SHEET_WEBHOOK_URL = 'https://script.google.com/macros/s/XXXX/exec';

const PRODUCTS = {
    'مشطة حرارية': 150,
    'بلاك مزيان': 130,
    'بلاك عادي': 50,
    'باك ديال المكياج فيه 30 بياسة': 200,
    'باك مكياج 15 بياسة': 100,
    'باك مكياج + بلاك': 250
};

const users = new Map();

function isArabic(text) {
    return /[\u0600-\u06FF]/.test(text);
}

function detectProduct(text) {
    text = text.toLowerCase();
    if (text.includes('مشطة') || text.includes('mechta') || text.includes('mchta')) return 'مشطة حرارية';
    if (text.includes('بلاك مزيان') || text.includes('black mzyan')) return 'بلاك مزيان';
    if (text.includes('مكياج') && text.includes('بلاك') || text.includes('makeup') && text.includes('black')) return 'باك مكياج + بلاك';
    if (text.includes('30') && (text.includes('مكياج') || text.includes('makeup') || text.includes('باك') || text.includes('bak'))) return 'باك ديال المكياج فيه 30 بياسة';
    if (text.includes('15') && (text.includes('مكياج') || text.includes('makeup') || text.includes('باك') || text.includes('bak'))) return 'باك مكياج 15 بياسة';
    if (text.includes('باك') && text.includes('مكياج') || text.includes('bak') && text.includes('makyaj') || text.includes('pack') && text.includes('makeup')) return 'NEED_CHOICE';
    if (text.includes('بلاك') || text.includes('black')) return 'NEED_BLACK_CHOICE';
    if (text.includes('بلاك عادي') || text.includes('black 3adi')) return 'بلاك عادي';
    return null;
}

async function saveToSheet(order) {
    try {
        await fetch(SHEET_WEBHOOK_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                'السمية': order.name,
                'المدينة + العنوان': order.city,
                'النمرة': order.phone,
                'البرودوي': order.product,
                'الثمن': order.price + ' درهم',
                'التاريخ': new Date().toLocaleDateString('en-GB')
            })
        });
        console.log('تسجلات الكموند ✅');
    } catch (e) {
        console.log('مشكل ف Sheets ولكن الروبوت غادي يكمل يجاوب', e.message);
    }
}

function getReply(rawText, id) {
    let text = rawText.toLowerCase();
    let arabic = isArabic(rawText);

    if (!users.has(id)) users.set(id, { product: null, waitingInfo: false });
    let user = users.get(id);

    const R = {
        ar: {
            salam: 'سلام الزين ديالي 🥰 مرحبا بيك ف Trumi Night Confessions ❤️\nشنو بغيتي؟',
            askProduct: 'شنو هو الباك اللي عجبك الزين؟ ❤️',
            askMakeupChoice: 'واش ديال 200 درهم (30 بياسة) ولا ديال 100 درهم (15 بياسة)؟ و راه التوصيل فابور ✨',
            askBlackChoice: 'واش بغيتي بلاك مزيان ب 130 درهم ولا بلاك عادي ب 50 درهم؟ ❤️',
            askInfo: (prod, price) => `واخا الزين ديالي 🥰 مزيان، ${prod} ب ${price} درهم و التوصيل فابور ليك ❤️ صيفطي ليا غير سميتك و فين ساكنة و النمرة ديالك`,
            confirm: (name, city, phone, prod, price) => `صافي الزين، الكموند ديالك هي: ${name}، ${city}، النمرة ${phone}، ${prod} ب ${price} درهم و التوصيل فابور ❤️ غادي نعيطو ليك باش نأكدو الكموند ديالك ✨`,
            bye: 'مرحبا بيك ف أي وقت ❤️',
            priceList: 'عندنا الزين ❤️\nمشطة حرارية 150 درهم\nبلاك مزيان 130 درهم\nبلاك عادي 50 درهم\nباك مكياج 30 بياسة 200 درهم\nباك مكياج 15 بياسة 100 درهم\nباك مكياج + بلاك 250 درهم\nو التوصيل فابور لجميع المدن ✨'
        },
        la: {
            salam: 'slm zin dyali 🥰 mrhba bik f Trumi Night Confessions ❤️\nchnu bghiti?',
            askProduct: 'chnu huwa l pack li 3jbek zin? ❤️',
            askMakeupChoice: 'wach dyal 200 dh (30 piece) wla dyal 100 dh (15 piece)? w rah tawsil fabour ✨',
            askBlackChoice: 'wach bghiti black mzyan b 130 dh wla black 3adi b 50 dh? ❤️',
            askInfo: (prod, price) => `wakha zin dyali 🥰 mzyan, ${prod} b ${price} dh w tawsil fabour lik ❤️ sifti liya ghir smiytek w fin sakna w nmra dyalk`,
            confirm: (name, city, phone, prod, price) => `safi zin, l commande dyalk hiya: ${name}, ${city}, nmra ${phone}, ${prod} b ${price} dh w tawsil fabour ❤️ ghadi n3ayto lik bach n2akdo l commande dyalk ✨`,
            bye: 'mrhba bik f ay wa9t ❤️',
            priceList: '3ndna zin ❤️\nmechta harariya 150 dh\nblack mzyan 130 dh\nblack 3adi 50 dh\npack makeup 30 piece 200 dh\npack makeup 15 piece 100 dh\npack makeup + black 250 dh\nw tawsil fabour ljami3 lmodon ✨'
        }
    };

    let L = arabic ? R.ar : R.la;

    if (text.includes('صافي شكرا') || text.includes('safi chokran') || text.includes('safi shukran') || text.includes('safi merci')) {
        users.delete(id);
        return { text: L.bye };
    }

    if (text === 'سلام' || text === 'slm' || text === 'salam' || text === 'السلام عليكم' || text === 'salam 3alaykom' || text === 'cc' || text === 'hi' || text === 'hello') {
        return { text: L.salam };
    }

    if (text.includes('شنو كتبيعو') || text.includes('chnu katbi3o') || text.includes('chnu katbi3') || text.includes('شنو عندكم') || text.includes('chnu 3ndkom') || text.includes('ثمن') || text.includes('شحال') || text.includes('taman') || text.includes('chhal') || text.includes('prix')) {
        return { text: L.priceList };
    }

    if (text.includes('توصيل') || text.includes('tawsil')) {
        return { text: arabic ? 'التوصيل فابور لجميع المدن الزين ❤️' : 'tawsil fabour ljami3 lmodon zin ❤️' };
    }

    let found = detectProduct(text);
    if (found === 'NEED_CHOICE') return { text: L.askMakeupChoice };
    if (found === 'NEED_BLACK_CHOICE') return { text: L.askBlackChoice };
    if (found) {
        user.product = found;
        user.waitingInfo = true;
        return { text: L.askInfo(found, PRODUCTS[found]) };
    }

    if (text.includes('بغيت نكموندي') || text.includes('bghit ncommandi') || text.includes('bghit nkomondi') || text.includes('بغيت نكوموندي') || text.includes('bghit') || text === '1') {
        if (!user.product) return { text: L.askProduct };
    }

    if (user.waitingInfo && user.product) {
        let phoneMatch = rawText.match(/(\+212|0)[\s\-]?[6-7][\s\-]?\d{2}[\s\-]?\d{2}[\s\-]?\d{2}[\s\-]?\d{2}/);
        let phone = phoneMatch ? phoneMatch[0] : null;
        if (phone && rawText.length > 15) {
            let parts = rawText.split(/[,،\n]/).map(s => s.trim()).filter(s => s);
            let withoutPhone = parts.filter(p => !p.includes(phone));
            let name = withoutPhone[0] || 'غير محدد';
            let city = withoutPhone.slice(1).join(' - ') || 'غير محدد';
            saveToSheet({ name: name, city: city, phone: phone, product: user.product, price: PRODUCTS[user.product] });
            users.delete(id);
            return { text: L.confirm(name, city, phone, user.product, PRODUCTS[user.product]) };
        } else {
            return { text: arabic ? 'واخا الزين 🥰 صيفطي ليا سميتك و فين ساكنة و النمرة ديالك ف ميساج واحد، مثال: فاطمة الزهراء، فاس بنسودة، 0775123456' : 'wakha zin 🥰 sifti liya smiytek w fin sakna w nmra dyalk f msg wa7ed, mithal: fatima zahra, fes bensouda, 0775123456' };
        }
    }

    return { text: arabic ? 'مرحبا بيك الزين ❤️ شنو بغيتي؟ إلا بغيتي تكوموندي كتبي: بغيت نكوموندي' : 'mrhba bik zin ❤️ chnu bghiti? ila bghiti tcommandi ktbi: bghit ncommandi' };
}

async function startBot() {
    const { state, saveCreds } = await useMultiFileAuthState('auth_info');
    const { version } = await fetchLatestBaileysVersion();

    const sock = makeWASocket({
        version,
        auth: state,
        logger: pino({ level: 'silent' }),
        printQRInTerminal: false,
        browser: ['Trumi Bot', 'Chrome', '1.0']
    });

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('connection.update', async (update) => {
        const { connection, lastDisconnect } = update;
        if (connection === 'open') {
            console.log('الروبوت خدام دابا ✅');
        }
        if (connection === 'close') {
            const shouldReconnect = (lastDisconnect?.error)?.output?.statusCode !== DisconnectReason.loggedOut;
            console.log('تقطع الاتصال، غادي نعاود نتصل...');
            if (shouldReconnect) startBot();
        }
    });

    if (!sock.authState.creds.registered) {
        try {
            await new Promise(r => setTimeout(r, 2000));
            const code = await sock.requestPairingCode(PHONE_NUMBER);
            console.log('الكود ديالك هو: ' + code);
            console.log('دخليه ف WhatsApp');
        } catch (e) {
            console.log('خطأ فالكود:', e.message);
        }
    }

    sock.ev.on('messages.upsert', async ({ messages }) => {
        for (const msg of messages) {
            try {
                if (!msg.message || msg.key.fromMe) continue;
                if (msg.key.remoteJid === 'status@broadcast') continue;

                const text = msg.message.conversation || msg.message.extendedTextMessage?.text || msg.message.imageMessage?.caption || '';
                if (!text) {
                    if (msg.message.audioMessage || msg.message.voiceMessage) {
                        await sock.sendMessage(msg.key.remoteJid, { text: 'سمعت الاوديو ديالك ❤️\nأنا ما كنفهمش الصوت مزيان، عافاك كتبي ليا شنو بغيتي' });
                    }
                    continue;
                }

                const reply = getReply(text.trim(), msg.key.remoteJid);
                if (reply) {
                    await sock.sendMessage(msg.key.remoteJid, { text: reply.text });
                }
            } catch (e) {
                console.log('خطأ:', e.message);
            }
        }
    });
}

startBot();
