import express from 'express';
import multer from 'multer';
import fs from 'node:fs/promises';
import fssync from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { exec } from 'node:child_process';
import { ATTACH_DIR, DIST_DIR, getSettings, saveSettings, publicSettings } from './store.js';
import { createTransport, fromAddress, describeSmtpError } from './mailer.js';
import { parseRecipientFile, buildWorkbook } from './excel.js';
import * as Jobs from './jobs.js';
import { sampleRows } from './sample.js';
import { loadBlocklist, flushBlocklist, getBlocked, listBlocked, removeBlocked } from './blocklist.js';
import { checkDomains, domainOf } from './domains.js';
import { testImap, describeImapError, imapConfig } from './bounces.js';

const PORT = Number(process.env.PORT) || 3737;
const HOST = process.env.HOST || '127.0.0.1';
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

const app = express();
app.disable('x-powered-by');

// Sadece bu bilgisayardan erişim: başka sitelerin tarayıcın üzerinden
// SMTP hesabınla mail atmasını engeller (DNS rebinding / CSRF koruması).
app.use((req, res, next) => {
  const host = String(req.headers.host || '').replace(/:\d+$/, '');
  if (!LOCAL_HOSTS.has(host)) return res.status(403).json({ error: 'Yalnızca localhost üzerinden erişilebilir.' });
  const origin = req.headers.origin;
  if (origin && req.method !== 'GET') {
    try {
      if (!LOCAL_HOSTS.has(new URL(origin).hostname)) return res.status(403).json({ error: 'İzin verilmeyen kaynak.' });
    } catch {
      return res.status(403).json({ error: 'İzin verilmeyen kaynak.' });
    }
  }
  next();
});

app.use(express.json({ limit: '40mb' }));

const memoryUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 25 * 1024 * 1024 } });

// Tarayıcılar dosya adını UTF-8 gönderir; multer latin1 okuyabiliyor, düzelt
function fixName(name) {
  if (/[^\x00-\xff]/.test(name)) return name; // zaten doğru çözülmüş
  const decoded = Buffer.from(name, 'latin1').toString('utf8');
  return decoded.includes('\uFFFD') ? name : decoded;
}

const safeDiskName = (name) => name.replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').slice(0, 180) || 'dosya';

const attachUpload = multer({
  storage: multer.diskStorage({
    destination(req, file, cb) {
      const id = crypto.randomBytes(6).toString('hex');
      file.attachId = id;
      const dir = path.join(ATTACH_DIR, id);
      fssync.mkdirSync(dir, { recursive: true });
      cb(null, dir);
    },
    filename(req, file, cb) {
      file.displayName = fixName(file.originalname);
      cb(null, safeDiskName(file.displayName));
    },
  }),
  limits: { fileSize: 20 * 1024 * 1024, files: 10 },
});

const api = express.Router();

// ---------- SMTP ayarları ----------

api.get('/ayarlar', async (req, res) => {
  res.json(publicSettings(await getSettings()));
});

api.put('/ayarlar', async (req, res) => {
  res.json(publicSettings(await saveSettings(req.body || {})));
});

api.post('/ayarlar/test', async (req, res) => {
  const s = await getSettings();
  if (!s.host) return res.status(400).json({ ok: false, error: 'Önce host adresini gir ve kaydet.' });
  const t = createTransport(s);
  try {
    await t.verify();
    res.json({ ok: true, message: `${s.host}:${s.port} bağlantısı ve giriş başarılı.` });
  } catch (err) {
    res.json({ ok: false, error: describeSmtpError(err) });
  } finally {
    t.close();
  }
});

// Geri dönen mailleri okumak için gelen kutusu (IMAP) bağlantı testi
api.post('/ayarlar/imap-test', async (req, res) => {
  const s = await getSettings();
  const host = imapConfig(s).host;
  if (!host) return res.json({ ok: false, error: 'Gelen kutusu (IMAP) adresini gir ve kaydet.' });
  if (!s.user || !s.pass) return res.json({ ok: false, error: 'Gelen kutusu SMTP ile aynı kullanıcı adı ve şifreyle açılır; önce onları kaydet.' });
  try {
    const r = await testImap(s);
    res.json({ ok: true, message: `${host} gelen kutusuna bağlanıldı (${r.messages} mail). Geri dönen mailler buradan okunacak.` });
  } catch (err) {
    res.json({ ok: false, error: describeImapError(err, s) });
  }
});

// ---------- geri dönen mailler ----------

api.get('/iadeler/durum', async (req, res) => {
  res.json(await Jobs.scanStatus());
});

api.post('/iadeler/tara', async (req, res) => {
  await Jobs.scanBouncesNow();
  res.json(await Jobs.scanStatus());
});

api.get('/gecersiz-adresler.xlsx', (req, res) => {
  const rows = listBlocked().map((b) => ({
    'E-posta': b.email,
    Sebep: b.reason,
    Tarih: new Date(b.at).toLocaleString('tr-TR'),
    'Gönderim': b.jobId || '',
  }));
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', 'attachment; filename="olmayan-adresler.xlsx"');
  res.send(buildWorkbook('Olmayan adresler', rows.length ? rows : [{ 'E-posta': '', Sebep: 'Henüz geri dönen adres yok' }]));
});

api.delete('/gecersiz-adresler/:email', (req, res) => {
  removeBlocked(req.params.email);
  res.json({ ok: true });
});

// ---------- alıcı listesi ----------

// Göndermeden önce: daha önce geri dönmüş adresler ve mail almayan alan adları
api.post('/alicilar/kontrol', async (req, res) => {
  const emails = Array.isArray(req.body?.emails) ? req.body.emails.map(String).slice(0, 60_000) : [];
  const domains = await checkDomains(emails.map(domainOf));
  const bad = {};
  let blocked = 0;
  let deadDomain = 0;
  for (const e of emails) {
    const b = getBlocked(e);
    if (b) {
      bad[e] = `Daha önce geri döndü: ${b.reason}`;
      blocked++;
      continue;
    }
    const d = domains.get(domainOf(e).toLowerCase());
    if (d && !d.ok) {
      bad[e] = d.reason;
      deadDomain++;
    }
  }
  res.json({
    bad,
    blocked,
    deadDomain,
    checked: emails.length,
    domains: domains.size,
    unknownDomains: [...domains.values()].filter((d) => d.unknown).length,
    at: new Date().toISOString(),
  });
});

api.post('/alicilar/oku', memoryUpload.single('dosya'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Dosya gelmedi.' });
  const name = fixName(req.file.originalname);
  const result = parseRecipientFile(req.file.buffer, name, req.body?.sayfa);
  res.json({ fileName: name, ...result });
});

api.get('/ornek/alicilar.xlsx', (req, res) => {
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', 'attachment; filename="ornek-alicilar.xlsx"');
  res.send(buildWorkbook('Alıcılar', sampleRows()));
});

// ---------- ekler ----------

api.post('/ekler', attachUpload.array('dosyalar', 10), (req, res) => {
  const files = (req.files || []).map((f) => ({ id: f.attachId, filename: f.displayName, size: f.size }));
  res.json({ files });
});

api.delete('/ekler/:id', async (req, res) => {
  const id = String(req.params.id).replace(/[^a-f0-9]/g, '');
  const dir = path.join(ATTACH_DIR, id);
  const files = fssync.existsSync(dir) ? await fs.readdir(dir) : [];
  if (files.some((f) => Jobs.attachmentInUse(path.join(dir, f)))) {
    return res.json({ ok: true, kept: true });
  }
  await fs.rm(dir, { recursive: true, force: true });
  res.json({ ok: true });
});

async function resolveAttachments(list = []) {
  const out = [];
  for (const a of list) {
    const id = String(a.id || '').replace(/[^a-f0-9]/g, '');
    const dir = path.join(ATTACH_DIR, id);
    const files = fssync.existsSync(dir) ? await fs.readdir(dir) : [];
    if (!id || !files.length) {
      throw Object.assign(new Error(`Ek bulunamadı: ${a.filename || id}. Ekleri yeniden yükle.`), { status: 400 });
    }
    const p = path.join(dir, files[0]);
    const stat = await fs.stat(p);
    out.push({ id, filename: a.filename || files[0], path: p, size: stat.size });
  }
  return out;
}

// ---------- test maili ----------

api.post('/test-mail', async (req, res) => {
  const { to, subject, html, data, attachments } = req.body || {};
  if (!to) return res.status(400).json({ ok: false, error: 'Test adresi gir.' });
  const s = await getSettings();
  if (!s.host) return res.status(400).json({ ok: false, error: 'Önce SMTP bağlantısını ayarla.' });
  const files = await resolveAttachments(attachments);
  const msg = Jobs.buildMessage(
    { subject: `[TEST] ${subject || ''}`, html: html || '', from: fromAddress(s), replyTo: s.replyTo, attachments: files },
    to,
    data || {},
  );
  const t = createTransport(s);
  try {
    const info = await t.sendMail(msg);
    res.json({ ok: true, message: `Test maili ${to} adresine gönderildi.`, messageId: info.messageId });
  } catch (err) {
    res.json({ ok: false, error: describeSmtpError(err) });
  } finally {
    t.close();
  }
});

// ---------- gönderimler ----------

const findJob = (req, res) => {
  const job = Jobs.getJob(req.params.id);
  if (!job) res.status(404).json({ error: 'Gönderim bulunamadı.' });
  return job;
};

api.get('/gonderimler', (req, res) => res.json(Jobs.listJobs()));

api.post('/gonderimler', async (req, res) => {
  const b = req.body || {};
  const attachments = await resolveAttachments(b.attachments);
  const job = await Jobs.createJob({ ...b, attachments });
  res.status(201).json(Jobs.summarize(job));
});

api.get('/gonderimler/:id', (req, res) => {
  const job = findJob(req, res);
  if (job) res.json(Jobs.summarize(job));
});

api.get('/gonderimler/:id/alicilar', (req, res) => {
  const job = findJob(req, res);
  if (job) res.json(Jobs.recipientPage(job, req.query));
});

api.get('/gonderimler/:id/rapor.xlsx', (req, res) => {
  const job = findJob(req, res);
  if (!job) return;
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="rapor-${job.id}.xlsx"`);
  res.send(buildWorkbook('Rapor', Jobs.reportRows(job)));
});

const actions = { duraklat: Jobs.pauseJob, devam: Jobs.resumeJob, iptal: Jobs.cancelJob, 'tekrar-dene': Jobs.retryFailed };

api.post('/gonderimler/:id/:action', (req, res) => {
  const job = findJob(req, res);
  if (!job) return;
  const fn = actions[req.params.action];
  if (!fn) return res.status(404).json({ error: 'Bilinmeyen işlem.' });
  res.json(Jobs.summarize(fn(job)));
});

api.delete('/gonderimler/:id', async (req, res) => {
  const job = findJob(req, res);
  if (!job) return;
  await Jobs.deleteJob(job);
  res.json({ ok: true });
});

app.use('/api', api);

// ---------- arayüz (derlenmiş React) ----------

if (fssync.existsSync(path.join(DIST_DIR, 'index.html'))) {
  app.use(express.static(DIST_DIR));
  app.use((req, res, next) => {
    if (req.method !== 'GET' || req.path.startsWith('/api')) return next();
    res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
}

app.use((req, res) => res.status(404).json({ error: 'Bulunamadı.' }));

// Hataları JSON olarak döndür
app.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    const msg = err.code === 'LIMIT_FILE_SIZE' ? 'Dosya çok büyük (en fazla 20 MB).' : `Yükleme hatası: ${err.message}`;
    return res.status(400).json({ error: msg });
  }
  const status = err.status || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ error: err.message || 'Sunucu hatası' });
});

await loadBlocklist();
const loaded = await Jobs.loadJobs();
Jobs.startAutoScan();
const server = app.listen(PORT, HOST, () => {
  const url = `http://localhost:${PORT}`;
  console.log(`\n  Toplu Posta hazır:  ${url}\n`);
  if (loaded) console.log(`  ${loaded} kayıtlı gönderim yüklendi.\n`);
  console.log('  Kapatmak için bu pencerede Ctrl+C.\n');
  if (process.env.TARAYICI_AC === '1') {
    const cmd = process.platform === 'win32' ? `start "" "${url}"` : process.platform === 'darwin' ? `open "${url}"` : `xdg-open "${url}"`;
    exec(cmd, () => {});
  }
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`\n  ${PORT} portu kullanımda. Başka bir port için: PORT=3838 npm start\n`);
    process.exit(1);
  }
  throw err;
});

async function shutdown() {
  await Jobs.flushAll();
  await flushBlocklist().catch(() => {});
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
