// Şablon motoru: {{Sütun Adı}} değişkenlerini alıcının Excel satırıyla doldurur.
// Hem sunucu (gerçek gönderim) hem arayüz (önizleme) bu dosyayı kullanır,
// böylece önizlemede gördüğün, gönderilenle birebir aynı olur.

const VAR_RE = /\{\{\s*([^{}]+?)\s*\}\}/g;

export function normKey(key) {
  return String(key).trim().replace(/\s+/g, ' ').toLocaleLowerCase('tr-TR');
}

export function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const EMAIL_ALIASES = ['email', 'e-mail', 'eposta', 'e-posta', 'mail'];

export function buildLookup(data, email) {
  const map = new Map();
  for (const [k, v] of Object.entries(data || {})) {
    map.set(normKey(k), v == null ? '' : String(v));
  }
  for (const alias of EMAIL_ALIASES) {
    if (!map.has(alias) && email) map.set(alias, email);
  }
  return map;
}

export function render(template, lookup, { html = true } = {}) {
  return String(template || '').replace(VAR_RE, (_, key) => {
    const value = lookup.get(normKey(key));
    if (value === undefined) return '';
    return html ? escapeHtml(value) : value;
  });
}

// Şablonda geçen değişken adları (yazıldığı haliyle, tekrarsız)
export function findVars(...templates) {
  const seen = new Map();
  for (const t of templates) {
    for (const m of String(t || '').matchAll(VAR_RE)) {
      const k = normKey(m[1]);
      if (!seen.has(k)) seen.set(k, m[1].trim());
    }
  }
  return [...seen.entries()].map(([key, label]) => ({ key, label }));
}

// Excel'de karşılığı olmayan değişkenler
export function missingVars(columns, ...templates) {
  const known = new Set([...columns.map(normKey), ...EMAIL_ALIASES]);
  return findVars(...templates).filter((v) => !known.has(v.key));
}
