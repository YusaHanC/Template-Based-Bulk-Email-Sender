import { useEffect, useRef, useState } from 'react';

// ---------- API ----------

async function request(method, url, body, isForm = false) {
  const opts = { method, headers: {} };
  if (body !== undefined) {
    if (isForm) opts.body = body;
    else {
      opts.headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(body);
    }
  }
  let res;
  try {
    res = await fetch(`/api${url}`, opts);
  } catch {
    throw new Error('Sunucuya ulaşılamadı. Bot penceresi açık mı? (npm start)');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Sunucu hatası (${res.status})`);
  return data;
}

export const api = {
  get: (url) => request('GET', url),
  post: (url, body) => request('POST', url, body ?? {}),
  put: (url, body) => request('PUT', url, body),
  del: (url) => request('DELETE', url),
  upload: (url, form) => request('POST', url, form, true),
};

// ---------- biçimlendirme ----------

const nf = new Intl.NumberFormat('tr-TR');
export const fmtNum = (n) => nf.format(n || 0);

export function fmtBytes(b) {
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${Math.round(b / 1024)} KB`;
  return `${(b / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;
}

export function fmtDate(iso, { time = true } = {}) {
  if (!iso) return '';
  const d = new Date(iso);
  const date = d.toLocaleDateString('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric' });
  return time ? `${date} ${fmtTime(iso)}` : date;
}

export function fmtTime(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
}

export function fmtDuration(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return 'birkaç saniye';
  if (seconds < 60) return `${Math.ceil(seconds)} sn`;
  const m = Math.round(seconds / 60);
  if (m < 60) return `${m} dk`;
  const h = Math.floor(m / 60);
  const rm = m % 60;
  if (h >= 24) {
    const d = Math.floor(h / 24);
    const rh = h % 24;
    return rh ? `${d} gün ${rh} sa` : `${d} gün`;
  }
  return rm ? `${h} sa ${rm} dk` : `${h} sa`;
}

export function estimateSeconds(count, delaySec, perHour, secondsPerMail, perDay = 0) {
  const per = secondsPerMail || Number(delaySec || 0) + 0.6;
  let s = count * per;
  if (perHour > 0 && count > perHour) s = Math.max(s, ((count - perHour) / perHour) * 3600 + perHour * per);
  // Günlük sınır: her dolu gün bir sonraki güne kayar
  if (perDay > 0 && count > perDay) s = Math.max(s, Math.floor((count - 1) / perDay) * 86400 + (((count - 1) % perDay) + 1) * per);
  return s;
}

// ---------- kalıcı durum (tarayıcıda) ----------

export function useStoredState(key, initial) {
  const [value, setValue] = useState(() => {
    try {
      const raw = localStorage.getItem(key);
      return raw ? { ...initialObj(initial), ...JSON.parse(raw) } : initial;
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    try {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Kota dolarsa (çok büyük liste) sadece bu oturumda tutulur
    }
  }, [key, value]);
  return [value, setValue];
}

const initialObj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});

export function useInterval(fn, ms) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    if (!ms) return undefined;
    const id = setInterval(() => ref.current(), ms);
    return () => clearInterval(id);
  }, [ms]);
}

// ---------- hash yönlendirme ----------

export const VIEWS = ['baglanti', 'alicilar', 'sablon', 'gonder', 'gonderimler', 'gonderim'];

function parseHash() {
  const [view, id] = window.location.hash.replace(/^#\/?/, '').split('/');
  return { view: VIEWS.includes(view) ? view : null, id: id ? decodeURIComponent(id) : null };
}

export function useRoute() {
  const [route, setRoute] = useState(parseHash);
  useEffect(() => {
    const on = () => setRoute(parseHash());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}

export function go(view, id) {
  window.location.hash = id ? `/${view}/${encodeURIComponent(id)}` : `/${view}`;
}

export const isActiveJob = (j) => ['running', 'queued', 'paused'].includes(j?.status);
