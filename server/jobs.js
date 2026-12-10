// Gönderim kuyruğu. Her gönderim (job) diske yazılır; sunucu kapanıp açılırsa
// kaldığı yerden devam ettirilebilir. Aynı anda tek gönderim, tek SMTP bağlantısı.

import fs from 'node:fs/promises';
import fssync from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { JOBS_DIR, readJson, writeJsonAtomic, getSettings } from './store.js';
import { createTransport, fromAddress, htmlToText, describeSmtpError, isFatalSmtpError } from './mailer.js';
import { render, buildLookup } from '../shared/template.js';
import { classify } from '../shared/recipients.js';
import { getBlocked, addBlocked } from './blocklist.js';
import { checkDomain, domainOf } from './domains.js';
import { fetchBounces, markSeen, classifyBounce, isFinalFailure, guessFromText, imapReady, imapConfig, describeImapError } from './bounces.js';

const jobs = new Map();
let worker = null;
let wakeWorker = null;

const now = () => new Date().toISOString();
const jobFile = (id) => path.join(JOBS_DIR, `${id}.json`);

// ---------- kalıcılık ----------

const saveTimers = new Map();
const writeChains = new Map();

function persist(job) {
  const { current, waitingUntil, waitingReason, ...data } = job;
  const prev = writeChains.get(job.id) || Promise.resolve();
  const next = prev
    .then(() => (jobs.has(job.id) ? writeJsonAtomic(jobFile(job.id), data) : null))
    .catch((e) => console.error('Gönderim kaydedilemedi:', e.message));
  writeChains.set(job.id, next);
  return next;
}

function save(job, immediate = false) {
  if (immediate) {
    clearTimeout(saveTimers.get(job.id));
    saveTimers.delete(job.id);
    return persist(job);
  }
  if (saveTimers.has(job.id)) return;
  saveTimers.set(
    job.id,
    setTimeout(() => {
      saveTimers.delete(job.id);
      persist(job);
    }, 1000),
  );
}

function log(job, type, message) {
  job.log.push({ at: now(), type, message });
  if (job.log.length > 200) job.log.splice(0, job.log.length - 200);
}

export async function loadJobs() {
  const files = (await fs.readdir(JOBS_DIR)).filter((f) => f.endsWith('.json'));
  for (const f of files) {
    const job = await readJson(path.join(JOBS_DIR, f), null);
    if (!job?.id || !Array.isArray(job.recipients)) continue;
    if (job.status === 'running' || job.status === 'queued') {
      job.status = 'paused';
      job.notice = 'Sunucu yeniden başlatıldığı için gönderim duraklatıldı. Kaldığı yerden devam ettirebilirsin.';
      log(job, 'pause', 'Sunucu yeniden başlatıldı');
    }
    jobs.set(job.id, job);
    save(job, true);
  }
  return jobs.size;
}

// ---------- özetler ----------

function counts(job) {
  const c = { total: job.recipients.length, sent: 0, bounced: 0, failed: 0, skipped: 0, pending: 0 };
  for (const r of job.recipients) c[r.status] = (c[r.status] || 0) + 1;
  return c;
}

function sendRate(job) {
  // Son 20 gönderimin ortalama aralığı (saniye)
  const times = [];
  for (let i = job.recipients.length - 1; i >= 0 && times.length < 21; i--) {
    const r = job.recipients[i];
    if (r.status === 'sent' && r.at) times.push(Date.parse(r.at));
  }
  if (times.length < 2) return null;
  times.sort((a, b) => a - b);
  return (times[times.length - 1] - times[0]) / (times.length - 1) / 1000;
}

export function summarize(job) {
  return {
    id: job.id,
    createdAt: job.createdAt,
    startedAt: job.startedAt,
    finishedAt: job.finishedAt,
    status: job.status,
    subject: job.subject,
    from: job.from,
    replyTo: job.replyTo,
    attachments: job.attachments.map((a) => ({ filename: a.filename, size: a.size })),
    delaySec: job.delaySec,
    perHour: job.perHour,
    perDay: job.perDay || 0,
    counts: counts(job),
    secondsPerMail: sendRate(job),
    lastError: job.lastError,
    notice: job.notice,
    current: job.current || null,
    waitingUntil: job.waitingUntil || null,
    waitingReason: job.waitingReason || null,
    log: job.log.slice(-30),
  };
}

export function listJobs() {
  return [...jobs.values()].map(summarize).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function getJob(id) {
  return jobs.get(id) || null;
}

export function recipientPage(job, { status = 'all', q = '', page = 1, pageSize = 50 }) {
  const needle = String(q).trim().toLocaleLowerCase('tr-TR');
  const filtered = [];
  job.recipients.forEach((r, i) => {
    if (status !== 'all' && r.status !== status) return;
    if (needle && !r.email.toLocaleLowerCase('tr-TR').includes(needle)) return;
    filtered.push({ n: i + 1, email: r.email, status: r.status, at: r.at, error: r.error, detail: r.detail });
  });
  const size = Math.min(Math.max(Number(pageSize) || 50, 10), 200);
  const pages = Math.max(1, Math.ceil(filtered.length / size));
  const p = Math.min(Math.max(Number(page) || 1, 1), pages);
  return { items: filtered.slice((p - 1) * size, p * size), total: filtered.length, page: p, pages, pageSize: size };
}

export function reportRows(job) {
  const label = { sent: 'Gönderildi', bounced: 'Geri döndü', failed: 'Gönderilemedi (hata)', skipped: 'Atlandı', pending: 'Gönderilmedi' };
  return job.recipients.map((r, i) => ({
    'Sıra': i + 1,
    'E-posta': r.email,
    Durum: label[r.status] || r.status,
    Zaman: r.at ? new Date(r.at).toLocaleString('tr-TR') : '',
    'Sebep / not': r.error || '',
    'Sunucu cevabı': r.detail || '',
    ...r.data,
  }));
}

// ---------- oluşturma ve kontrol ----------

export async function createJob({ subject, html, rows, emailColumn, attachments, delaySec, perHour, perDay }) {
  const settings = await getSettings();
  if (!settings.host) throw Object.assign(new Error('Önce SMTP bağlantısını ayarla.'), { status: 400 });
  if (!subject?.trim()) throw Object.assign(new Error('Konu boş olamaz.'), { status: 400 });
  if (!html?.trim()) throw Object.assign(new Error('HTML şablon boş olamaz.'), { status: 400 });
  if (!Array.isArray(rows) || !rows.length) throw Object.assign(new Error('Alıcı listesi boş.'), { status: 400 });

  for (const a of attachments) {
    if (!fssync.existsSync(a.path)) throw Object.assign(new Error(`Ek bulunamadı: ${a.filename}`), { status: 400 });
  }

  const recipients = classify(rows, emailColumn).map((r) => {
    const blocked = r.status === 'ok' ? getBlocked(r.email) : null;
    return {
      email: r.email,
      data: r.data,
      status: r.status === 'ok' && !blocked ? 'pending' : 'skipped',
      error: blocked ? `Daha önce geri döndü: ${blocked.reason}` : r.status === 'ok' ? undefined : r.reason,
    };
  });
  if (!recipients.some((r) => r.status === 'pending')) {
    throw Object.assign(new Error('Listede geçerli adres yok.'), { status: 400 });
  }

  const job = {
    id: `${new Date().toISOString().slice(0, 10)}-${crypto.randomBytes(3).toString('hex')}`,
    createdAt: now(),
    startedAt: null,
    finishedAt: null,
    status: 'queued',
    subject,
    html,
    from: fromAddress(settings),
    replyTo: settings.replyTo || '',
    attachments,
    delaySec: Math.min(Math.max(Number(delaySec) || 0, 0), 600),
    perHour: Math.max(Number(perHour) || 0, 0),
    perDay: Math.max(Number(perDay) || 0, 0),
    recipients,
    log: [],
    lastError: null,
    notice: null,
  };
  log(job, 'create', `${recipients.length} satırlık gönderim oluşturuldu`);
  jobs.set(job.id, job);
  await save(job, true);
  kick();
  return job;
}

export function pauseJob(job) {
  if (!['running', 'queued'].includes(job.status)) return job;
  job.status = 'paused';
  job.notice = null;
  log(job, 'pause', 'Duraklatıldı');
  save(job, true);
  wake();
  return job;
}

export function resumeJob(job) {
  if (job.status !== 'paused') return job;
  job.status = 'queued';
  job.lastError = null;
  job.notice = null;
  job.guardAck = hardBounces(job); // oran uyarısını gördü, yeni iadeler birikince tekrar uyar
  log(job, 'resume', 'Devam ettirildi');
  save(job, true);
  kick();
  return job;
}

export function cancelJob(job) {
  if (['done', 'cancelled'].includes(job.status)) return job;
  job.status = 'cancelled';
  job.finishedAt = now();
  let n = 0;
  for (const r of job.recipients) {
    if (r.status === 'pending') {
      r.status = 'skipped';
      r.error = 'Gönderim iptal edildi';
      n++;
    }
  }
  log(job, 'cancel', `İptal edildi, ${n} alıcıya gönderilmedi`);
  save(job, true);
  wake();
  return job;
}

export function retryFailed(job) {
  let n = 0;
  for (const r of job.recipients) {
    if (r.status === 'failed') {
      r.status = 'pending';
      r.error = undefined;
      n++;
    }
  }
  if (!n) return job;
  if (job.status !== 'running') job.status = 'queued';
  job.finishedAt = null;
  job.lastError = null;
  log(job, 'retry', `${n} hatalı alıcı tekrar sıraya alındı`);
  save(job, true);
  kick();
  return job;
}

export async function deleteJob(job) {
  if (['running', 'queued'].includes(job.status)) {
    throw Object.assign(new Error('Devam eden gönderim silinemez. Önce duraklat veya iptal et.'), { status: 400 });
  }
  jobs.delete(job.id);
  await writeChains.get(job.id);
  await fs.rm(jobFile(job.id), { force: true });
}

export function attachmentInUse(filePath) {
  return [...jobs.values()].some(
    (j) => !['done', 'cancelled'].includes(j.status) && j.attachments.some((a) => a.path === filePath),
  );
}

// ---------- mesaj ----------

export function buildMessage({ subject, html, from, replyTo, attachments }, email, data) {
  const lookup = buildLookup(data, email);
  const body = render(html, lookup, { html: true });
  return {
    from,
    to: email,
    replyTo: replyTo || undefined,
    subject: render(subject, lookup, { html: false }),
    html: body,
    text: htmlToText(body),
    attachments: attachments.map((a) => ({ filename: a.filename, path: a.path })),
  };
}

// ---------- işçi döngüsü ----------

function wake() {
  if (wakeWorker) {
    const w = wakeWorker;
    wakeWorker = null;
    w();
  }
}

function sleep(ms) {
  return new Promise((resolve) => {
    const t = setTimeout(() => {
      wakeWorker = null;
      resolve();
    }, ms);
    wakeWorker = () => {
      clearTimeout(t);
      resolve();
    };
  });
}

function kick() {
  wake();
  if (!worker) worker = runLoop().finally(() => (worker = null));
}

function nextRunnable() {
  const all = [...jobs.values()];
  return (
    all.find((j) => j.status === 'running') ||
    all.filter((j) => j.status === 'queued').sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0] ||
    null
  );
}

// Sağlayıcı limitleri hesap başınadır: bütün gönderimlerde son X sürede giden mailler sayılır
function sentTimes(windowMs) {
  const from = Date.now() - windowMs;
  const out = [];
  for (const j of jobs.values()) {
    for (const r of j.recipients) {
      if ((r.status === 'sent' || r.status === 'bounced') && r.at) {
        const t = Date.parse(r.at);
        if (t > from) out.push(t);
      }
    }
  }
  return out.sort((a, b) => a - b);
}

const isLoopback = (host) => /^(127\.\d+\.\d+\.\d+|localhost|::1|\[::1\])$/i.test(String(host || '').trim());

function limitWait(job) {
  for (const [limit, windowMs, reason] of [
    [job.perDay, 86400_000, 'day'],
    [job.perHour, 3600_000, 'hour'],
  ]) {
    if (!limit) continue;
    const t = sentTimes(windowMs);
    if (t.length >= limit) return { ms: t[t.length - limit] + windowMs - Date.now() + 500, reason };
  }
  return { ms: 0 };
}

async function runLoop() {
  let transport = null;
  let transportKey = '';
  try {
    for (;;) {
      const job = nextRunnable();
      if (!job) break;

      if (job.status === 'queued') {
        job.status = 'running';
        job.startedAt ||= now();
        log(job, 'start', 'Gönderim başladı');
        save(job, true);
      }

      const r = job.recipients.find((x) => x.status === 'pending');
      if (!r) {
        job.status = 'done';
        job.finishedAt = now();
        const c = counts(job);
        log(job, 'done', `Tamamlandı: ${c.sent} gönderildi, ${c.failed} hata, ${c.skipped} atlandı`);
        save(job, true);
        continue;
      }

      const wait = limitWait(job);
      if (wait.ms > 0) {
        job.waitingUntil = new Date(Date.now() + wait.ms).toISOString();
        job.waitingReason = wait.reason;
        await sleep(Math.min(wait.ms, 60_000));
        job.waitingUntil = null;
        job.waitingReason = null;
        continue;
      }

      // Daha önce "adres yok" diye dönmüş adrese tekrar gönderme
      const blocked = getBlocked(r.email);
      if (blocked) {
        r.status = 'skipped';
        r.error = `Daha önce geri döndü: ${blocked.reason}`;
        save(job);
        continue;
      }

      const settings = await getSettings();

      // Alan adı mail almıyorsa gönderme (iade gelmesini ve hesabın kilitlenmesini önler).
      // Bilgisayardaki deneme sunucusuna giderken gerek yok: mail zaten dışarı çıkmıyor.
      if (!isLoopback(settings.host)) {
        job.current = r.email;
        const domain = await checkDomain(domainOf(r.email));
        job.current = null;
        if (job.status !== 'running' || r.status !== 'pending') continue;
        if (!domain.ok) {
          r.status = 'skipped';
          r.error = `${domain.reason}, gönderilmedi`;
          save(job);
          continue;
        }
      }

      const key = JSON.stringify([settings.host, settings.port, settings.security, settings.user, settings.pass, settings.allowSelfSigned]);
      if (!transport || key !== transportKey) {
        transport?.close();
        transport = createTransport(settings, { pool: true });
        transportKey = key;
      }

      job.current = r.email;
      try {
        const info = await transport.sendMail(buildMessage(job, r.email, r.data));
        if (r.status === 'pending' || r.status === 'skipped') {
          r.status = 'sent';
          r.error = undefined;
        }
        r.at = now();
        r.messageId = info.messageId;
      } catch (err) {
        if (isFatalSmtpError(err)) {
          job.current = null;
          if (job.status === 'running') {
            job.status = 'paused';
            job.lastError = describeSmtpError(err);
            log(job, 'error', job.lastError);
          }
          save(job, true);
          transport.close();
          transport = null;
          continue;
        }
        if (r.status === 'pending') {
          r.status = 'failed';
          r.error = describeSmtpError(err);
          r.at = now();
        }
      }
      job.current = null;
      save(job);

      if (job.status === 'running' && job.delaySec > 0 && job.recipients.some((x) => x.status === 'pending')) {
        await sleep(job.delaySec * 1000);
      }
    }
  } finally {
    transport?.close();
  }
}

// ---------- geri dönen mailler ----------

const GUARD_MIN = 5; // en az bu kadar "adres yok" iadesi
const GUARD_RATE = 0.1; // ve gönderilenlerin %10'u geçerse gönderim durur
const GUARD_STEP = 10; // devam ettirildikten sonra bu kadar yeni iade birikince tekrar durur
const EMAIL_RE = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi;

function hardBounces(job) {
  return job.recipients.filter((r) => r.status === 'bounced' && r.bounce?.hard).length;
}

function checkGuard(job) {
  if (job.status !== 'running' && job.status !== 'queued') return;
  const hard = hardBounces(job);
  const out = job.recipients.filter((r) => r.status === 'sent' || r.status === 'bounced').length;
  const ack = job.guardAck || 0;
  if (hard < GUARD_MIN || hard / Math.max(out, 1) < GUARD_RATE) return;
  if (ack && hard - ack < GUARD_STEP) return;
  job.status = 'paused';
  job.notice = `Gönderilen ${out} mailden ${hard} tanesi "böyle bir adres yok" diye geri döndü (%${Math.round((hard / out) * 100)}). Yandex gibi sağlayıcılar olmayan adreslere çok mail gönderen hesabı 24 saat kilitliyor. Bu yüzden gönderimi durdurdum. Bu adresler bir daha denenmeyecek; listeyi kontrol ettikten sonra devam edebilirsin.`;
  log(job, 'pause', `Geri dönen adres oranı yüksek (${hard}/${out}), duraklatıldı`);
  save(job, true);
  wake();
}

function pickByEmail(list, date) {
  if (!list?.length) return null;
  const limit = date ? Date.parse(date) + 5 * 60_000 : Infinity;
  return list
    .filter((x) => x.r.at && Date.parse(x.r.at) <= limit)
    .sort((a, b) => Date.parse(b.r.at) - Date.parse(a.r.at))[0] || null;
}

function markBounced(job, r, report, date) {
  const c = classifyBounce(report);
  r.status = 'bounced';
  r.error = c.label + (report.status ? ` (${report.status})` : '');
  r.detail = report.diagnostic || undefined;
  r.bounce = { kind: c.kind, hard: c.hard, status: report.status || '', at: date ? new Date(date).toISOString() : now() };
  log(job, 'bounce', `${r.email}: ${c.label}`);
  if (c.hard) addBlocked(r.email, { kind: c.kind, reason: c.label, jobId: job.id });
}

// Okunan iade bildirimlerini gönderimlerdeki alıcılarla eşleştirir
export function applyBounces(bounces) {
  const byId = new Map();
  const byEmail = new Map();
  for (const job of jobs.values()) {
    for (const r of job.recipients) {
      if (r.status !== 'sent' && r.status !== 'bounced') continue;
      if (r.messageId) byId.set(r.messageId.replace(/[<>]/g, '').toLowerCase(), { job, r });
      const k = r.email.toLowerCase();
      if (!byEmail.has(k)) byEmail.set(k, []);
      byEmail.get(k).push({ job, r });
    }
  }

  let found = 0;
  const touched = new Set();
  for (const b of bounces) {
    const viaId = b.messageIds.map((id) => byId.get(id)).filter(Boolean);
    let reports = b.recipients;
    if (!reports.length) {
      // Standart rapor yoksa: orijinal mailin kimliğinden ya da metinde geçen adreslerden bul
      const emails = new Set(viaId.map((x) => x.r.email.toLowerCase()));
      if (!emails.size) for (const m of b.text.matchAll(EMAIL_RE)) if (byEmail.has(m[0].toLowerCase())) emails.add(m[0].toLowerCase());
      if (emails.size > 3) continue; // çok adres geçiyor, emin değiliz
      reports = [...emails].map((e) => guessFromText(b.text, e));
    }
    for (const rep of reports) {
      if (!isFinalFailure(rep)) continue; // gecikme bildirimi: sağlayıcı hâlâ deniyor
      const email = rep.email.toLowerCase();
      const hit = viaId.find((x) => x.r.email.toLowerCase() === email) || pickByEmail(byEmail.get(email), b.date);
      if (!hit || hit.r.status === 'bounced') continue;
      markBounced(hit.job, hit.r, rep, b.date);
      touched.add(hit.job);
      found++;
    }
  }
  for (const job of touched) {
    save(job);
    checkGuard(job);
  }
  return { found };
}

const scan = { running: null, lastAt: null, ok: null, error: null, found: 0, checked: 0, failKey: null };

const imapKey = (s) => JSON.stringify([s.imapEnabled, s.imapHost, s.imapPort, s.imapSecurity, s.host, s.user, s.pass]);

// Taranacak en eski tarih: son 30 günde mail gönderilmiş gönderimlerin başlangıcı
function scanSince() {
  const monthAgo = Date.now() - 30 * 86400_000;
  let min = null;
  for (const j of jobs.values()) {
    if (!j.startedAt) continue;
    const t = Date.parse(j.startedAt);
    const active = j.recipients.some((r) => (r.status === 'sent' || r.status === 'bounced') && r.at && Date.parse(r.at) > monthAgo);
    if (active && (min === null || t < min)) min = t;
  }
  return min === null ? null : new Date(Math.max(min, monthAgo) - 86400_000);
}

export async function scanStatus() {
  const s = await getSettings();
  return {
    enabled: Boolean(s.imapEnabled),
    ready: imapReady(s),
    host: imapConfig(s).host,
    running: Boolean(scan.running),
    lastAt: scan.lastAt,
    ok: scan.ok,
    error: scan.error,
    found: scan.found,
    checked: scan.checked,
  };
}

export function scanBouncesNow() {
  if (scan.running) return scan.running;
  scan.running = (async () => {
    const s = await getSettings();
    if (!imapReady(s)) {
      throw Object.assign(new Error('Gelen kutusu ayarlı değil. Bağlantı sayfasında "Geri dönen mailleri oku" bölümünü doldur.'), { status: 400 });
    }
    const since = scanSince();
    try {
      const bounces = since ? await fetchBounces(s, since) : [];
      const res = applyBounces(bounces);
      markSeen(bounces.map((b) => b.id));
      Object.assign(scan, { ok: true, error: null, found: res.found, checked: bounces.length, failKey: null });
    } catch (e) {
      Object.assign(scan, { ok: false, error: describeImapError(e, s), found: 0, checked: 0, failKey: imapKey(s) });
    }
    scan.lastAt = now();
  })().finally(() => {
    scan.running = null;
  });
  return scan.running;
}

// Gönderim sürerken 2 dakikada bir, bittikten sonraki 3 gün 10 dakikada bir kendiliğinden bakar
export function startAutoScan() {
  setInterval(async () => {
    try {
      if (scan.running) return;
      const s = await getSettings();
      if (!imapReady(s)) return;
      if (scan.failKey === imapKey(s)) return; // aynı ayarla giriş başarısızsa tekrar tekrar deneme (hesabı kilitletmesin)
      const all = [...jobs.values()];
      const active = all.some((j) => j.status === 'running');
      const since = Date.now() - 3 * 86400_000;
      const recent = all.some((j) => j.recipients.some((r) => r.status === 'sent' && r.at && Date.parse(r.at) > since));
      if (!active && !recent) return;
      const every = active ? 2 * 60_000 : 10 * 60_000;
      if (scan.lastAt && Date.now() - Date.parse(scan.lastAt) < every) return;
      await scanBouncesNow();
    } catch {
      // bir sonraki turda tekrar denenir
    }
  }, 30_000).unref();
}

export async function flushAll() {
  for (const job of jobs.values()) await save(job, true);
}
