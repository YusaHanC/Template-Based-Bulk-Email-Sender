// Deneme sunucusu: gerçek mail göndermeden botu test etmek için.
//
//  SMTP 127.0.0.1:2525  Gelen mailleri data/test-gelen/ klasörüne .eml olarak kaydeder.
//  IMAP 127.0.0.1:1143  Sahte gelen kutusu. Kullanıcı: deneme  Şifre: deneme
//
// Alıcı adresine göre davranış (gerçek sağlayıcıları taklit eder):
//   "iade" veya "bounce" geçen adresler  → SMTP anında reddeder (550)
//   "yok" geçen adresler                 → kabul edilir, sonra "böyle bir adres yok" iadesi gelir
//   "spam" geçen adresler                → kabul edilir, sonra "spam olarak reddedildi" iadesi gelir
//   "dolu" geçen adresler                → kabul edilir, sonra "posta kutusu dolu" iadesi gelir
//   "gecik" geçen adresler               → kabul edilir, sonra "gecikiyor" bildirimi gelir (iade sayılmaz)
//
// Arayüzde "Deneme sunucusu" sağlayıcısını seç, şifreye "deneme" yaz.

import { SMTPServer } from 'smtp-server';
import hoodiecrow from 'hoodiecrow-imap';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = path.join(root, 'data', 'test-gelen');
fs.mkdirSync(dir, { recursive: true });

const SMTP_PORT = Number(process.env.SMTP_PORT) || 2525;
const IMAP_PORT = Number(process.env.IMAP_PORT) || 1143;
let count = 0;

// ---------- sahte gelen kutusu ----------

const imap = hoodiecrow({
  plugins: ['SPECIAL-USE', 'ID', 'UIDPLUS'],
  users: { deneme: { password: 'deneme' } },
  storage: {
    INBOX: { messages: [] },
    '': { separator: '/', folders: { Spam: { 'special-use': '\\Junk', messages: [] } } },
  },
});

const SCENARIOS = [
  { test: /yok/i, action: 'failed', status: '5.1.1', diag: '550 5.1.1 <%s>: Recipient address rejected: User unknown in virtual mailbox table' },
  { test: /spam/i, action: 'failed', status: '5.7.1', diag: '554 5.7.1 Message rejected under suspicion of SPAM' },
  { test: /dolu/i, action: 'failed', status: '5.2.2', diag: '552 5.2.2 <%s>: Mailbox full, quota exceeded' },
  { test: /gecik/i, action: 'delayed', status: '4.4.1', diag: '451 4.4.1 Connection timed out, will retry' },
];

function bounceMessage({ to, from, headers, scenario }) {
  const boundary = `----=_Iade_${crypto.randomBytes(6).toString('hex')}`;
  const id = `${crypto.randomBytes(8).toString('hex')}@deneme.local`;
  const date = new Date().toUTCString();
  const diag = scenario.diag.replace('%s', to);
  const failed = scenario.action === 'failed';
  const subject = failed ? 'Undelivered Mail Returned to Sender' : 'Delayed Mail (still being retried)';
  return [
    'From: Mail Delivery System <MAILER-DAEMON@deneme.local>',
    `To: ${from}`,
    `Subject: ${subject}`,
    `Date: ${date}`,
    `Message-ID: <${id}>`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/report; report-type=delivery-status; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset=utf-8',
    '',
    failed ? `Mesajınız aşağıdaki alıcıya teslim edilemedi:\r\n\r\n<${to}>: ${diag}` : `Mesajınız henüz teslim edilemedi, tekrar denenecek:\r\n\r\n<${to}>: ${diag}`,
    '',
    `--${boundary}`,
    'Content-Type: message/delivery-status',
    '',
    'Reporting-MTA: dns; deneme.local',
    `Arrival-Date: ${date}`,
    '',
    `Final-Recipient: rfc822; ${to}`,
    `Original-Recipient: rfc822; ${to}`,
    `Action: ${scenario.action}`,
    `Status: ${scenario.status}`,
    'Remote-MTA: dns; mx.alici.example',
    `Diagnostic-Code: smtp; ${diag}`,
    '',
    `--${boundary}`,
    'Content-Type: text/rfc822-headers',
    '',
    headers.trim(),
    '',
    `--${boundary}--`,
    '',
  ].join('\r\n');
}

// ---------- SMTP ----------

const server = new SMTPServer({
  authOptional: true,
  allowInsecureAuth: true,
  disabledCommands: ['STARTTLS'],
  onAuth(auth, session, cb) {
    cb(null, { user: auth.username });
  },
  onRcptTo(address, session, cb) {
    if (/iade|bounce/i.test(address.address)) {
      const err = new Error('Böyle bir posta kutusu yok (deneme sunucusu)');
      err.responseCode = 550;
      return cb(err);
    }
    cb();
  },
  onData(stream, session, cb) {
    const chunks = [];
    stream.on('data', (c) => chunks.push(c));
    stream.on('end', () => {
      count++;
      const raw = Buffer.concat(chunks);
      const recipients = session.envelope.rcptTo.map((r) => r.address);
      const to = recipients.join(',');
      const file = `${String(count).padStart(5, '0')}-${to.replace(/[^a-z0-9@._-]/gi, '_')}.eml`;
      fs.writeFileSync(path.join(dir, file), raw);
      console.log(`  #${count}  ${to}`);
      cb();

      // Karşı sunucu sonradan reddediyormuş gibi gönderenin kutusuna bildirim düşür
      const headers = raw.toString('utf8').split(/\r?\n\r?\n/)[0];
      const from = session.envelope.mailFrom?.address || 'gonderen@deneme.local';
      for (const rcpt of recipients) {
        const scenario = SCENARIOS.find((s) => s.test.test(rcpt));
        if (!scenario) continue;
        setTimeout(() => {
          const folder = scenario.test.source === 'spam' ? 'Spam' : 'INBOX';
          imap.appendMessage(folder, [], new Date(), bounceMessage({ to: rcpt, from, headers, scenario }));
          console.log(`      ↳ ${folder}: ${rcpt} için ${scenario.action === 'failed' ? 'iade' : 'gecikme'} bildirimi (${scenario.status})`);
        }, 1500);
      }
    });
  },
});

server.listen(SMTP_PORT, '127.0.0.1', () => {
  imap.listen(IMAP_PORT, '127.0.0.1', () => {
    console.log(`\n  Deneme SMTP sunucusu:  127.0.0.1:${SMTP_PORT}`);
    console.log(`  Deneme gelen kutusu:   127.0.0.1:${IMAP_PORT}  (kullanıcı: deneme, şifre: deneme)`);
    console.log(`  Gelen mailler: ${dir}\n`);
  });
});
