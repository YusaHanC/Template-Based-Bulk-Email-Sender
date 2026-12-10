import fs from 'node:fs/promises';
import fssync from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(ROOT_DIR, 'data');
export const JOBS_DIR = path.join(DATA_DIR, 'gonderimler');
export const ATTACH_DIR = path.join(DATA_DIR, 'ekler');
export const DIST_DIR = path.join(ROOT_DIR, 'dist');
const SETTINGS_FILE = path.join(DATA_DIR, 'smtp-ayarlari.json');

for (const dir of [DATA_DIR, JOBS_DIR, ATTACH_DIR]) fssync.mkdirSync(dir, { recursive: true });

export async function readJson(file, fallback) {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8'));
  } catch {
    return fallback;
  }
}

// Önce geçici dosyaya yazar, sonra yerine koyar: yazma sırasında kapanırsa dosya bozulmaz.
export async function writeJsonAtomic(file, data, { pretty = false } = {}) {
  const body = JSON.stringify(data, null, pretty ? 2 : 0);
  const tmp = `${file}.${process.pid}.tmp`;
  await fs.writeFile(tmp, body);
  try {
    await fs.rename(tmp, file);
  } catch {
    // Windows'ta antivirüs dosyayı tutuyorsa doğrudan yaz
    await fs.writeFile(file, body);
    await fs.rm(tmp, { force: true });
  }
}

const SETTINGS_DEFAULTS = {
  host: '',
  port: 587,
  security: 'starttls', // ssl | starttls | none
  user: '',
  pass: '',
  fromName: '',
  fromEmail: '',
  replyTo: '',
  allowSelfSigned: false,
  // Geri dönen mailleri okumak için gelen kutusu (IMAP). Kullanıcı adı/şifre SMTP ile aynı.
  imapEnabled: true,
  imapHost: '', // boşsa SMTP host'undan tahmin edilir (smtp.yandex.com → imap.yandex.com)
  imapPort: 993,
  imapSecurity: 'ssl', // ssl | starttls | none
};

export async function getSettings() {
  return { ...SETTINGS_DEFAULTS, ...(await readJson(SETTINGS_FILE, {})) };
}

export async function saveSettings(patch) {
  const current = await getSettings();
  const next = { ...current };
  for (const key of Object.keys(SETTINGS_DEFAULTS)) {
    if (!(key in patch)) continue;
    if (key === 'pass' && (patch.pass === undefined || patch.pass === null || patch.pass === '')) continue;
    next[key] = patch[key];
  }
  next.port = Number(next.port) || SETTINGS_DEFAULTS.port;
  next.host = String(next.host || '').trim();
  next.user = String(next.user || '').trim();
  next.fromEmail = String(next.fromEmail || '').trim();
  next.replyTo = String(next.replyTo || '').trim();
  next.allowSelfSigned = Boolean(next.allowSelfSigned);
  next.imapEnabled = Boolean(next.imapEnabled);
  next.imapHost = String(next.imapHost || '').trim();
  next.imapPort = Number(next.imapPort) || SETTINGS_DEFAULTS.imapPort;
  await writeJsonAtomic(SETTINGS_FILE, next, { pretty: true });
  return next;
}

// Şifre arayüze asla geri gönderilmez
export function publicSettings(s) {
  const { pass, ...rest } = s;
  return { ...rest, hasPassword: Boolean(pass) };
}
