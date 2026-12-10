// SMTP adresinden gelen kutusu (IMAP) adresini tahmin eder. Hem sunucu hem arayüz kullanır.
export function guessImapHost(smtpHost) {
  const h = String(smtpHost || '').trim().toLowerCase();
  if (!h) return '';
  if (/(^|\.)yandex\.|(^|\.)ya\.ru$/.test(h)) return 'imap.yandex.com';
  if (h === 'smtp.gmail.com' || h === 'smtp.googlemail.com') return 'imap.gmail.com';
  if (h.startsWith('smtp.')) return `imap.${h.slice(5)}`;
  return h; // cPanel vb.: mail.alanadi.com hem SMTP hem IMAP
}

export const isYandex = (host) => /(^|\.)yandex\.|(^|\.)ya\.ru$/i.test(String(host || '').trim());
