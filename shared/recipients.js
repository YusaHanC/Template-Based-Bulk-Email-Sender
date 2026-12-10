// Alıcı listesi kuralları: e-posta çıkarma, doğrulama, mükerrer tespiti.

const EXTRACT_RE = /[^\s@<>()[\]\\,;:"']+@[^\s@<>()[\]\\,;:"']+\.[^\s@<>()[\]\\,;:"'.]{2,}/;
const STRICT_RE = /^[^\s@<>()[\]\\,;:"']+@[^\s@<>()[\]\\,;:"'.]+(\.[^\s@<>()[\]\\,;:"'.]+)*\.[a-z¡-￿]{2,}$/i;

// "Ayşe Kaya <ayse@firma.com>" gibi hücrelerden adresi çeker
export function extractEmail(cell) {
  const text = String(cell ?? '').trim();
  if (!text) return '';
  const m = text.match(EXTRACT_RE);
  return m ? m[0].replace(/\.+$/, '') : text;
}

export function isEmail(value) {
  return STRICT_RE.test(String(value || ''));
}

const HEADER_HINTS = [/^e-?posta/i, /^e-?mail/i, /^mail/i, /posta/i, /mail/i];

// E-posta sütununu önce başlıktan, bulamazsa içerikten tahmin eder
export function detectEmailColumn(columns, rows) {
  for (const hint of HEADER_HINTS) {
    const hit = columns.find((c) => hint.test(c));
    if (hit) return hit;
  }
  let best = null;
  let bestScore = 0;
  const sample = rows.slice(0, 200);
  for (const c of columns) {
    const score = sample.filter((r) => isEmail(extractEmail(r[c]))).length;
    if (score > bestScore) {
      best = c;
      bestScore = score;
    }
  }
  return best;
}

// Her satıra durum verir: ok | invalid | duplicate | blocked
// bad: adres kontrolünün sonucu { "adres": "sebep" } (olmayan adres, mail almayan alan adı)
export function classify(rows, emailColumn, bad = null) {
  const seen = new Set();
  return rows.map((data, index) => {
    const email = extractEmail(data[emailColumn]);
    if (!email) return { index, email: '', data, status: 'invalid', reason: 'Adres boş' };
    if (!isEmail(email)) return { index, email, data, status: 'invalid', reason: 'Geçersiz adres' };
    const key = email.toLocaleLowerCase('tr-TR');
    if (seen.has(key)) return { index, email, data, status: 'duplicate', reason: 'Listede tekrar ediyor' };
    seen.add(key);
    const why = bad?.[email] || bad?.[key];
    if (why) return { index, email, data, status: 'blocked', reason: why };
    return { index, email, data, status: 'ok' };
  });
}

export function countStatuses(classified) {
  const c = { ok: 0, invalid: 0, duplicate: 0, blocked: 0 };
  for (const r of classified) c[r.status]++;
  return c;
}
