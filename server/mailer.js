import nodemailer from 'nodemailer';
import { convert } from 'html-to-text';

export function createTransport(s, { pool = false } = {}) {
  return nodemailer.createTransport({
    host: s.host,
    port: Number(s.port) || 587,
    secure: s.security === 'ssl',
    requireTLS: s.security === 'starttls',
    ignoreTLS: s.security === 'none',
    auth: s.user ? { user: s.user, pass: s.pass } : undefined,
    pool,
    maxConnections: 1,
    maxMessages: 100,
    connectionTimeout: 20_000,
    greetingTimeout: 15_000,
    socketTimeout: 60_000,
    tls: s.allowSelfSigned ? { rejectUnauthorized: false } : undefined,
  });
}

export function fromAddress(s) {
  const address = s.fromEmail || s.user;
  return s.fromName ? { name: s.fromName, address } : address;
}

export function htmlToText(html) {
  try {
    return convert(html, {
      wordwrap: 100,
      selectors: [
        { selector: 'img', format: 'skip' },
        { selector: 'a', options: { hideLinkHrefIfSameAsText: true } },
      ],
    });
  } catch {
    return '';
  }
}

const TLS_HINT = '465 için "SSL/TLS", 587 için "STARTTLS" seç.';

// Sağlayıcının hesabı spam şüphesiyle durdurduğunu gösteren cevaplar (Yandex: "looks like spam",
// "Spam limit exceeded", "rejected under suspicion of SPAM"). Denemeye devam etmek engeli uzatır.
const SPAM_BLOCK = /looks like spam|spam limit|suspicion of spam|rejected under suspicion|message rejected as spam|spam message rejected/i;

// SMTP hatalarını anlaşılır Türkçe mesaja çevirir
export function describeSmtpError(err) {
  const code = err?.code || '';
  const msg = String(err?.message || '');
  const response = String(err?.response || '');
  if (SPAM_BLOCK.test(`${response} ${msg}`)) {
    return `Sağlayıcı gönderimi spam şüphesiyle durdurdu (${(response || msg).slice(0, 160)}). Yandex'te bu engel 24 saat sürer; bu sürede mail göndermeyi denersen 24 saat daha uzar. En az bir gün bekle, sonra hızı düşürüp devam et.`;
  }
  if (code === 'EAUTH') {
    return 'Kullanıcı adı veya şifre kabul edilmedi. Gmail/Yandex kullanıyorsan normal şifre yerine "uygulama şifresi" gerekir.';
  }
  if (code === 'EDNS' || /ENOTFOUND|EAI_AGAIN/.test(msg)) return 'Sunucu adresi bulunamadı. Host adını kontrol et.';
  if (/ECONNREFUSED/.test(msg)) return 'Sunucu bağlantıyı reddetti. Port numarası doğru mu?';
  if (code === 'ETIMEDOUT' || /timeout/i.test(msg)) return `Sunucu yanıt vermedi (zaman aşımı). Port ve güvenlik ayarını kontrol et. ${TLS_HINT}`;
  if (code === 'ETLS' || /wrong version number|ssl3_get_record|tls/i.test(msg)) return `Güvenlik ayarı sunucuyla uyuşmuyor. ${TLS_HINT}`;
  if (/self[- ]signed|certificate/i.test(msg)) return 'Sunucunun SSL sertifikası doğrulanamadı. Gelişmiş ayarlardan "kendinden imzalı sertifikaya izin ver" seçeneğini açabilirsin.';
  if (code === 'ECONNECTION' || code === 'ESOCKET') return `Sunucuya bağlanılamadı: ${msg}`;
  if (code === 'EENVELOPE') return response ? `Alıcı reddedildi: ${response}` : 'Alıcı adresi sunucu tarafından reddedildi.';
  if (code === 'EMESSAGE' && /ENOENT/.test(msg)) return 'Ek dosya bulunamadı. Ekleri yeniden yükle.';
  return response || msg || 'Bilinmeyen hata';
}

// Bu hatalar alıcıya değil sunucuya/hesaba ait: gönderim duraklatılır, alıcı sırada kalır
export function isFatalSmtpError(err) {
  const code = err?.code || '';
  if (['EAUTH', 'EDNS', 'ETIMEDOUT', 'ETLS', 'ECONNECTION', 'ESOCKET', 'EPROTOCOL'].includes(code)) return true;
  const rc = Number(err?.responseCode) || 0;
  const text = `${err?.response || ''} ${err?.message || ''}`;
  if (rc === 421 || rc === 454) return true;
  if (SPAM_BLOCK.test(text)) return true;
  if (/quota|rate limit|too many|limit exceeded|daily|sending limit/i.test(text)) return true;
  return false;
}
