// Olmadığı anlaşılan adresler. Bir kez "böyle bir adres yok" diye geri dönen ya da
// alan adı mail almayan adreslere sonraki gönderimlerde hiç mail atılmaz:
// Yandex gibi sağlayıcılar olmayan adreslere tekrar tekrar gönderen hesabı kilitliyor.

import path from 'node:path';
import { DATA_DIR, readJson, writeJsonAtomic } from './store.js';

const FILE = path.join(DATA_DIR, 'gecersiz-adresler.json');
const entries = new Map();
let timer = null;

const key = (email) => String(email || '').trim().toLowerCase();

export async function loadBlocklist() {
  const data = await readJson(FILE, {});
  for (const [email, info] of Object.entries(data)) entries.set(email, info);
  return entries.size;
}

function persist() {
  clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    writeJsonAtomic(FILE, Object.fromEntries(entries), { pretty: true }).catch((e) =>
      console.error('Geçersiz adres listesi kaydedilemedi:', e.message),
    );
  }, 500);
}

export function getBlocked(email) {
  return entries.get(key(email)) || null;
}

export function addBlocked(email, { kind, reason, jobId } = {}) {
  const k = key(email);
  if (!k || entries.has(k)) return;
  entries.set(k, { kind, reason, jobId: jobId || null, at: new Date().toISOString() });
  persist();
}

export function removeBlocked(email) {
  if (entries.delete(key(email))) persist();
}

export function listBlocked() {
  return [...entries.entries()].map(([email, info]) => ({ email, ...info })).sort((a, b) => b.at.localeCompare(a.at));
}

export async function flushBlocklist() {
  if (!timer) return;
  clearTimeout(timer);
  timer = null;
  await writeJsonAtomic(FILE, Object.fromEntries(entries), { pretty: true });
}
