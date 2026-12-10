// Geri dönen mailler (iade / "gönderilmedi" bildirimleri).
// SMTP sunucusu maili kabul ettikten sonra karşı taraf reddederse, sağlayıcı
// (Yandex, Gmail...) gönderen kutusuna bir bildirim maili yollar. Burada o kutuya
// IMAP ile bağlanıp bu bildirimleri okuyoruz; hiçbir maili silmez, okundu yapmaz.

import { ImapFlow } from 'imapflow';
import { simpleParser } from 'mailparser';
import { guessImapHost } from '../shared/mailhost.js';

export { guessImapHost };

// ---------- bağlantı ----------

export function imapConfig(s) {
  const security = s.imapSecurity || 'ssl';
  return {
    host: String(s.imapHost || '').trim() || guessImapHost(s.host),
    port: Number(s.imapPort) || (security === 'ssl' ? 993 : 143),
    security,
  };
}

export function imapReady(s) {
  return Boolean(s.imapEnabled && s.user && s.pass && imapConfig(s).host);
}

function createClient(s) {
  const c = imapConfig(s);
  const client = new ImapFlow({
    host: c.host,
    port: c.port,
    secure: c.security === 'ssl',
    doSTARTTLS: c.security === 'starttls' ? true : c.security === 'none' ? false : undefined,
    auth: { user: s.user, pass: s.pass },
    logger: false,
    disableAutoIdle: true,
    connectionTimeout: 20_000,
    greetingTimeout: 15_000,
    socketTimeout: 90_000,
    tls: s.allowSelfSigned ? { rejectUnauthorized: false } : undefined,
  });
  client.on('error', () => {}); // hatalar çağıran tarafta yakalanıyor
  return client;
}

export function describeImapError(err, s = {}) {
  const host = imapConfig(s).host;
  const yandex = /yandex/.test(host);
  if (err?.authenticationFailed || /AUTHENTICATIONFAILED|LOGIN failed|Invalid credentials|authentication failed/i.test(`${err?.responseText || ''} ${err?.message || ''}`)) {
    return yandex
      ? 'Gelen kutusuna giriş yapılamadı. Yandex Posta → Ayarlar → E-posta programları bölümünde "IMAP ile" seçeneğinin açık olduğundan emin ol. Uygulama şifresi kullanıyorsan türü "Posta" olmalı.'
      : 'Gelen kutusuna giriş yapılamadı. Kullanıcı adı/şifre ile IMAP erişiminin açık olduğunu kontrol et.';
  }
  const code = err?.code || '';
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') return `IMAP sunucusu bulunamadı (${host}). Gelen kutusu adresini kontrol et.`;
  if (code === 'ECONNREFUSED') return 'IMAP sunucusu bağlantıyı reddetti. Port doğru mu? (SSL için genelde 993)';
  if (code === 'ETIMEDOUT' || code === 'CONNECT_TIMEOUT' || code === 'GREETING_TIMEOUT' || /timeout/i.test(err?.message || '')) {
    return 'IMAP sunucusu yanıt vermedi (zaman aşımı). Port ve güvenlik ayarını kontrol et.';
  }
  if (/certificate|self[- ]signed/i.test(err?.message || '')) return 'IMAP sunucusunun SSL sertifikası doğrulanamadı.';
  return `Gelen kutusu okunamadı: ${err?.responseText || err?.message || 'bilinmeyen hata'}`;
}

export async function testImap(s) {
  const client = createClient(s);
  await client.connect();
  try {
    const box = await client.mailboxOpen('INBOX', { readOnly: true });
    return { messages: box.exists };
  } finally {
    await client.logout().catch(() => client.close());
  }
}

// ---------- bildirim maillerini bulma ----------

const BOUNCE_FROM = /mailer-daemon|postmaster|mail delivery|maildelivery|mailerdaemon|mail-daemon/i;
const BOUNCE_SUBJECT =
  /undeliver|not delivered|non[- ]?delivery|delivery status notification|delivery fail|delivery has failed|failure notice|returned mail|returned to sender|could not be delivered|mail delivery failed|message not delivered|недоставлен|не доставлен|не может быть доставлено|teslim edilemedi|iletilemedi|ulaştırılamadı|gönderilemedi/i;

function looksLikeBounce(envelope) {
  const from = envelope?.from?.[0] || {};
  const subject = envelope?.subject || '';
  return BOUNCE_FROM.test(`${from.address || ''} ${from.name || ''}`) || BOUNCE_SUBJECT.test(subject);
}

const seen = new Set(); // bu oturumda işlenmiş bildirimler (aynı maili tekrar indirmemek için)

// since tarihinden beri gelen kutusu ve spam klasöründeki bildirimleri okur
export async function fetchBounces(s, since) {
  const client = createClient(s);
  await client.connect();
  const out = [];
  try {
    const folders = ['INBOX'];
    try {
      const junk = (await client.list()).find((f) => f.specialUse === '\\Junk');
      if (junk) folders.push(junk.path);
    } catch {
      // klasör listesi alınamazsa sadece gelen kutusu
    }
    for (const folder of folders) {
      let lock;
      try {
        lock = await client.getMailboxLock(folder, { readOnly: true });
      } catch {
        continue;
      }
      try {
        const validity = String(client.mailbox?.uidValidity ?? '');
        const uids = await client.search({ since }, { uid: true });
        if (!uids?.length) continue;
        const wanted = [];
        for await (const msg of client.fetch(uids, { uid: true, envelope: true }, { uid: true })) {
          const id = `${folder}:${validity}:${msg.uid}`;
          if (!seen.has(id) && looksLikeBounce(msg.envelope)) wanted.push(msg.uid);
        }
        for (let i = 0; i < wanted.length; i += 25) {
          const chunk = wanted.slice(i, i + 25);
          const msgs = await client.fetchAll(chunk, { uid: true, envelope: true, source: true, internalDate: true }, { uid: true });
          for (const msg of msgs) {
            const id = `${folder}:${validity}:${msg.uid}`;
            try {
              const parsed = await parseBounce(msg.source);
              out.push({ id, date: msg.internalDate || msg.envelope?.date || null, ...parsed });
            } catch {
              // bozuk mail: atla
            }
          }
        }
      } finally {
        lock.release();
      }
    }
  } finally {
    await client.logout().catch(() => client.close());
  }
  return out;
}

// Eşleştirme bittikten sonra çağrılır; eşleşmeyen bildirimler bir dahaki taramada yeniden denenir
export function markSeen(ids) {
  for (const id of ids) seen.add(id);
}

// ---------- bildirimi çözümleme ----------

const unfold = (s) => s.replace(/\r?\n[ \t]+/g, ' ');

function field(block, name) {
  const m = block.match(new RegExp(`^${name}:[ \\t]*(.*)$`, 'im'));
  return m ? m[1].trim() : '';
}

function cleanAddress(v) {
  const m = String(v || '').match(/[^\s<>;"']+@[^\s<>;"']+/);
  return m ? m[0].replace(/[.,]+$/, '').toLowerCase() : '';
}

export async function parseBounce(source) {
  const raw = Buffer.isBuffer(source) ? source.toString('utf8') : String(source);
  const mail = await simpleParser(source, { skipImageLinks: true, skipTextToHtml: true });
  const extra = (mail.attachments || [])
    .filter((a) => /^(message\/|text\/)/i.test(a.contentType || ''))
    .map((a) => a.content?.toString('utf8') || '')
    .join('\n');
  const text = unfold(`${mail.text || ''}\n${extra}\n${raw}`);

  // RFC 3464 teslim raporu: her alıcı için Final-Recipient / Action / Status / Diagnostic-Code
  const recipients = new Map();
  const parts = text.split(/(?=^Final-Recipient:)/im).slice(1);
  for (const part of parts) {
    const block = part.split(/\r?\n\r?\n/)[0];
    const email = cleanAddress(field(block, 'Final-Recipient').replace(/^[^;]*;/, '')) || cleanAddress(field(block, 'Original-Recipient').replace(/^[^;]*;/, ''));
    if (!email || recipients.has(email)) continue;
    recipients.set(email, {
      email,
      action: field(block, 'Action').toLowerCase(),
      status: (field(block, 'Status').match(/[245]\.\d{1,3}\.\d{1,3}/) || [''])[0],
      diagnostic: field(block, 'Diagnostic-Code').replace(/^[^;]*;\s*/, '').slice(0, 400),
    });
  }

  // İade maline eklenmiş orijinal mailin Message-ID'si (bizim gönderdiğimiz maili bulur)
  const own = String(mail.messageId || '').replace(/[<>]/g, '').toLowerCase();
  const messageIds = [...new Set([...text.matchAll(/^Message-ID:\s*<([^>\s]+)>/gim)].map((m) => m[1].toLowerCase()))].filter((id) => id !== own);

  return {
    subject: mail.subject || '',
    recipients: [...recipients.values()],
    messageIds,
    text: text.slice(0, 20_000),
  };
}

// Rapor yoksa metinden ilk durum kodu ve sunucu cevabı
export function guessFromText(text, email) {
  const lines = text.split(/\r?\n/);
  const near = lines.find((l) => email && l.toLowerCase().includes(email) && /\b[45]\d\d\b|[45]\.\d\.\d/.test(l)) || lines.find((l) => /\b5\d\d\b.*\b5\.\d{1,3}\.\d{1,3}\b/.test(l)) || '';
  const status = (near.match(/\b[45]\.\d{1,3}\.\d{1,3}\b/) || text.match(/\b5\.\d{1,3}\.\d{1,3}\b/) || [''])[0];
  return { email, action: '', status, diagnostic: near.trim().slice(0, 400) };
}

// ---------- sebebi sınıflandırma ----------

const NO_USER =
  /user unknown|unknown user|no such user|unknown recipient|recipient unknown|does not exist|doesn't exist|not exist|mailbox unavailable|mailbox not found|no mailbox|mailbox (?:is )?disabled|account (?:is )?disabled|account (?:has been )?(?:disabled|deactivated|suspended)|invalid recipient|recipient address rejected|address rejected|user not found|not a valid mailbox|recipnotfound|recipientnotfound|no such mailbox|nosuchuser|address unknown|нет такого пользователя|не существует|пользователь не найден/i;
const NO_DOMAIN = /host not found|domain not found|no mx|nxdomain|name or service not known|unrouteable|domain (?:does not exist|name not found)|no route to host/i;
const FULL = /mailbox (?:is )?full|over ?quota|quota exceeded|insufficient storage|exceeded storage|переполнен/i;
const SPAM = /spam|blocked|block ?list|blacklist|policy|reputation|not authori[sz]ed|access denied|dmarc|\bspf\b|dkim|content rejected|rejected for policy|suspicion/i;

export const BOUNCE_LABEL = {
  nouser: 'Böyle bir adres yok',
  nodomain: 'Alan adı mail almıyor',
  full: 'Posta kutusu dolu',
  spam: 'Karşı sunucu reddetti (spam/politika)',
  other: 'Teslim edilemedi',
};

export function classifyBounce({ status = '', diagnostic = '' }) {
  const t = `${status} ${diagnostic}`;
  let kind = 'other';
  if (/^5\.1\.(1|0|6|10)$/.test(status) || NO_USER.test(diagnostic)) kind = 'nouser';
  else if (/^5\.(1\.2|4\.4)$/.test(status) || NO_DOMAIN.test(diagnostic)) kind = 'nodomain';
  else if (/^[45]\.2\.2$/.test(status) || FULL.test(t)) kind = 'full';
  else if (/^5\.7\./.test(status) || SPAM.test(diagnostic)) kind = 'spam';
  return { kind, label: BOUNCE_LABEL[kind], hard: kind === 'nouser' || kind === 'nodomain' };
}

// Kalıcı hata mı? (4.x.x geçici: sağlayıcı tekrar deniyor, sonra ayrı bildirim gelir)
export function isFinalFailure(r) {
  if (r.action) return /fail/.test(r.action);
  if (r.status) return r.status.startsWith('5');
  return true;
}
