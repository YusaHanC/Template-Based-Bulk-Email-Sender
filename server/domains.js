// Alan adı kontrolü: adresin @ sonrası mail alabiliyor mu (DNS'te MX kaydı var mı)?
// Mail kutusunun kendisini doğrulamaz; o ancak mail gidip geri dönünce anlaşılır.

import dns from 'node:dns/promises';

const cache = new Map();
const TTL = 6 * 3600_000;
const MISSING = new Set(['ENOTFOUND', 'ENODATA']);

function withTimeout(promise, ms) {
  let t;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      t = setTimeout(() => reject(Object.assign(new Error('DNS zaman aşımı'), { code: 'ETIMEOUT' })), ms);
    }),
  ]).finally(() => clearTimeout(t));
}

async function hasAddress(domain) {
  for (const fn of [dns.resolve4, dns.resolve6]) {
    try {
      if ((await withTimeout(fn(domain), 6000)).length) return true;
    } catch (e) {
      if (!MISSING.has(e.code)) return null; // DNS'e ulaşılamadı: bilinmiyor
    }
  }
  return false;
}

async function lookup(domain) {
  try {
    const mx = await withTimeout(dns.resolveMx(domain), 8000);
    const real = mx.filter((m) => m.exchange && m.exchange !== '.');
    if (real.length) return { ok: true };
    if (mx.length) return { ok: false, reason: 'Alan adı mail kabul etmiyor' };
  } catch (e) {
    if (e.code === 'ENOTFOUND') return { ok: false, reason: 'Alan adı bulunamadı' };
    if (e.code !== 'ENODATA') return { ok: true, unknown: true }; // internet/DNS sorunu: engelleme
  }
  // MX yoksa standart gereği alan adının kendi IP'si denenir
  const a = await hasAddress(domain);
  if (a === null) return { ok: true, unknown: true };
  return a ? { ok: true } : { ok: false, reason: 'Alan adının mail sunucusu yok' };
}

export async function checkDomain(domain) {
  const d = String(domain || '').trim().toLowerCase().replace(/\.$/, '');
  if (!d) return { ok: false, reason: 'Alan adı boş' };
  const hit = cache.get(d);
  if (hit && Date.now() - hit.at < TTL) return hit.result;
  const pending = lookup(d);
  cache.set(d, { at: Date.now(), result: pending });
  const result = await pending;
  // Bilinmeyen sonuçları saklama, bir sonraki seferde yeniden dene
  if (result.unknown) cache.delete(d);
  else cache.set(d, { at: Date.now(), result });
  return result;
}

export const domainOf = (email) => String(email || '').split('@').pop();

// Çok sayıda alan adını sınırlı eşzamanlılıkla kontrol eder
export async function checkDomains(domains, concurrency = 12) {
  const list = [...new Set(domains.map((d) => String(d).toLowerCase()))];
  const out = new Map();
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(concurrency, list.length) }, async () => {
      while (i < list.length) {
        const d = list[i++];
        out.set(d, await checkDomain(d));
      }
    }),
  );
  return out;
}
