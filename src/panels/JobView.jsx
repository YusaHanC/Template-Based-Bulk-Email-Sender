import { useCallback, useEffect, useRef, useState } from 'react';
import {
  PauseIcon,
  PlayIcon,
  ArrowClockwiseIcon,
  DownloadSimpleIcon,
  StopIcon,
  TrashIcon,
  MagnifyingGlassIcon,
  CaretLeftIcon,
  EnvelopeOpenIcon,
  ArrowBendUpLeftIcon,
} from '@phosphor-icons/react';
import { api, estimateSeconds, fmtDate, fmtDuration, fmtNum, fmtTime, go, useInterval } from '../lib.js';
import { Button, ConfirmDialog, Notice, Pager, Postmark, SkeletonRows, Stamp, Waves } from '../ui.jsx';

const FILTERS = [
  ['all', 'Tümü', 'total'],
  ['sent', 'Gönderildi', 'sent'],
  ['bounced', 'Geri döndü', 'bounced'],
  ['failed', 'Hata', 'failed'],
  ['skipped', 'Atlandı', 'skipped'],
  ['pending', 'Sırada', 'pending'],
];

export default function JobView({ id, refreshJobs }) {
  const [job, setJob] = useState(null);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('all');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState(null);
  const [busy, setBusy] = useState('');
  const [ask, setAsk] = useState(null);
  const prev = useRef(new Map());

  const load = useCallback(async () => {
    try {
      const [s, r] = await Promise.all([
        api.get(`/gonderimler/${id}`),
        api.get(`/gonderimler/${id}/alicilar?status=${filter}&q=${encodeURIComponent(q)}&page=${page}&pageSize=50`),
      ]);
      setJob(s);
      setRows(r);
      setError('');
    } catch (e) {
      setError(e.message);
    }
  }, [id, filter, q, page]);

  useEffect(() => {
    load();
  }, [load]);

  const live = job && (job.status === 'running' || job.status === 'queued');
  useInterval(load, live ? 1500 : 0);

  // Yeni damgalanan satırları bul (basma animasyonu sadece onlarda)
  const fresh = new Set();
  if (rows) {
    for (const it of rows.items) {
      const before = prev.current.get(it.n);
      if (before === 'pending' && it.status !== 'pending') fresh.add(it.n);
    }
  }
  useEffect(() => {
    if (rows) for (const it of rows.items) prev.current.set(it.n, it.status);
  }, [rows]);

  const act = async (action) => {
    setBusy(action);
    try {
      setJob(await api.post(`/gonderimler/${id}/${action}`));
      await Promise.all([load(), refreshJobs()]);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy('');
      setAsk(null);
    }
  };

  const remove = async () => {
    setBusy('sil');
    try {
      await api.del(`/gonderimler/${id}`);
      await refreshJobs();
      go('gonderimler');
    } catch (e) {
      setError(e.message);
      setBusy('');
      setAsk(null);
    }
  };

  if (error && !job) {
    return (
      <div className="page">
        <BackLink />
        <Notice tone="error" title="Gönderim açılamadı">{error}</Notice>
      </div>
    );
  }
  if (!job) {
    return (
      <div className="page">
        <BackLink />
        <div className="card">
          <SkeletonRows rows={6} cols={4} />
        </div>
      </div>
    );
  }

  const c = { bounced: 0, ...job.counts };
  const processed = c.sent + c.bounced + c.failed;
  const base = processed + c.pending;
  const progress = base ? processed / base : 0;
  const finished = job.status === 'done' || job.status === 'cancelled';
  const remaining = estimateSeconds(c.pending, job.delaySec, job.perHour, job.secondsPerMail, job.perDay);
  const stampLine = `${fmtNum(processed)}/${fmtNum(base)}`;

  return (
    <div className="page">
      <BackLink />
      <header className="job-head">
        <h1>{job.subject}</h1>
        <p className="job-head__meta">
          {typeof job.from === 'string' ? job.from : `${job.from?.name} <${job.from?.address}>`}
          <span aria-hidden="true"> · </span>
          {fmtDate(job.createdAt)}
          {job.attachments.length > 0 && <span>, {job.attachments.length} ek</span>}
        </p>
      </header>

      <section className="cancel" aria-label="İlerleme">
        <Postmark status={job.status} date={job.finishedAt || job.startedAt || job.createdAt} line={stampLine} />
        <div className="cancel__body">
          <Waves value={progress} status={job.status} label={`Gönderim ilerlemesi: ${fmtNum(processed)} / ${fmtNum(base)}`} />
          <div className="cancel__stats">
            <Stat n={c.sent} label="gönderildi" tone="sent" />
            <Stat n={c.bounced} label="geri döndü" tone="failed" />
            <Stat n={c.failed} label="hata" tone="failed" />
            <Stat n={c.skipped} label="atlandı" tone="skipped" />
            <Stat n={c.pending} label="sırada" tone="pending" />
          </div>
          <p className="cancel__info" aria-live="polite">
            {job.status === 'running' && job.waitingUntil &&
              (job.waitingReason === 'day'
                ? `Günlük sınıra ulaşıldı. ${fmtDate(job.waitingUntil)} civarında kendiliğinden devam edecek.`
                : `Saatlik sınıra ulaşıldı. ${fmtTime(job.waitingUntil)} civarında kendiliğinden devam edecek.`)}
            {job.status === 'running' && !job.waitingUntil && c.pending > 0 && (
              <>
                Kalan süre yaklaşık {fmtDuration(remaining)}
                {job.current && (
                  <>
                    . Şu an: <span className="mono">{job.current}</span>
                  </>
                )}
              </>
            )}
            {job.status === 'queued' && 'Sırada, önceki gönderim bitince başlayacak.'}
            {job.status === 'paused' && c.pending > 0 && `${fmtNum(c.pending)} alıcı bekliyor. Devam ettirdiğinde kaldığı yerden sürer.`}
            {job.status === 'done' && `${fmtDate(job.finishedAt)} tarihinde tamamlandı.`}
            {job.status === 'cancelled' && 'İptal edildi; kalan alıcılara gönderilmedi.'}
          </p>
        </div>
      </section>

      <Returns live={live} onFound={() => Promise.all([load(), refreshJobs()])} />

      {job.lastError && (
        <Notice
          tone="error"
          title="Gönderim duraklatıldı"
          action={
            <Button size="sm" onClick={() => go('baglanti')}>
              Bağlantı ayarları
            </Button>
          }
        >
          {job.lastError} Sorunu düzelttikten sonra “Devam et” de.
        </Notice>
      )}
      {job.notice && !job.lastError && <Notice tone="warn">{job.notice}</Notice>}
      {error && <Notice tone="error">{error}</Notice>}

      <div className="job-actions">
        {(job.status === 'running' || job.status === 'queued') && (
          <Button icon={PauseIcon} onClick={() => act('duraklat')} busy={busy === 'duraklat'}>
            Duraklat
          </Button>
        )}
        {job.status === 'paused' && (
          <Button variant="primary" icon={PlayIcon} onClick={() => act('devam')} busy={busy === 'devam'}>
            Devam et
          </Button>
        )}
        {c.failed > 0 && (
          <Button icon={ArrowClockwiseIcon} onClick={() => act('tekrar-dene')} busy={busy === 'tekrar-dene'}>
            Hatalıları tekrar dene ({fmtNum(c.failed)})
          </Button>
        )}
        <a className="btn btn--secondary" href={`/api/gonderimler/${id}/rapor.xlsx`} download>
          <DownloadSimpleIcon size={16} weight="bold" aria-hidden="true" />
          <span>Rapor (Excel)</span>
        </a>
        {c.bounced > 0 && (
          <a className="btn btn--ghost" href="/api/gecersiz-adresler.xlsx" download>
            <DownloadSimpleIcon size={16} weight="bold" aria-hidden="true" />
            <span>Olmayan adresler</span>
          </a>
        )}
        <span className="job-actions__gap" />
        {!finished && (
          <Button variant="danger" icon={StopIcon} onClick={() => setAsk('iptal')}>
            İptal et
          </Button>
        )}
        {finished && (
          <Button variant="danger" icon={TrashIcon} onClick={() => setAsk('sil')}>
            Kaydı sil
          </Button>
        )}
      </div>

      <section className="recips" aria-label="Alıcılar">
        <div className="recips__bar">
          <div className="filter-tabs" role="tablist" aria-label="Duruma göre filtre">
            {FILTERS.map(([key, label, countKey]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={filter === key}
                className="filter-tabs__item"
                onClick={() => {
                  setFilter(key);
                  setPage(1);
                }}
              >
                {label} <span className="num">{fmtNum(c[countKey])}</span>
              </button>
            ))}
          </div>
          <label className="search">
            <MagnifyingGlassIcon size={16} aria-hidden="true" />
            <span className="visually-hidden">Adres ara</span>
            <input
              className="search__input"
              type="search"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
              placeholder="Adres ara"
            />
          </label>
        </div>

        <div className="table-wrap card">
          <table className="table">
            <thead>
              <tr>
                <th className="col-n">#</th>
                <th>E-posta</th>
                <th>Durum</th>
                <th>Not</th>
              </tr>
            </thead>
            <tbody>
              {rows?.items.map((r) => (
                <tr key={r.n}>
                  <td className="col-n num">{r.n}</td>
                  <td className="cell-email">{r.email || <span className="muted">boş</span>}</td>
                  <td>
                    <Stamp status={r.status} at={r.at} seed={r.email + r.n} fresh={fresh.has(r.n)} sending={r.status === 'pending' && job.current === r.email} />
                  </td>
                  <td className="cell-note">
                    {r.error}
                    {r.detail && <span className="cell-note__detail">{r.detail}</span>}
                  </td>
                </tr>
              ))}
              {rows && !rows.items.length && (
                <tr>
                  <td colSpan={4} className="table__empty">
                    {q ? 'Aramaya uyan adres yok.' : 'Bu filtrede alıcı yok.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {rows && <Pager page={rows.page} pages={rows.pages} onPage={setPage} />}
      </section>

      <ConfirmDialog
        open={ask === 'iptal'}
        title="Gönderim iptal edilsin mi?"
        confirmLabel="İptal et"
        onConfirm={() => act('iptal')}
        onClose={() => setAsk(null)}
        busy={busy === 'iptal'}
      >
        <p>
          Sıradaki <strong className="num">{fmtNum(c.pending)}</strong> alıcıya mail gönderilmeyecek. Bu işlem geri alınamaz; sadece duraklatmak istiyorsan “Duraklat”ı kullan.
        </p>
      </ConfirmDialog>
      <ConfirmDialog open={ask === 'sil'} title="Kayıt silinsin mi?" confirmLabel="Kaydı sil" onConfirm={remove} onClose={() => setAsk(null)} busy={busy === 'sil'}>
        <p>Bu gönderimin alıcı sonuçları kalıcı olarak silinir. Gerekirse önce raporu indir.</p>
      </ConfirmDialog>
    </div>
  );
}

// Gelen kutusundaki "gönderilmedi" bildirimleri: son kontrol ve elle kontrol
function Returns({ live, onFound }) {
  const [state, setState] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    try {
      setState(await api.get('/iadeler/durum'));
    } catch {
      // sunucu hatası üstte zaten gösteriliyor
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);
  useInterval(refresh, live ? 10_000 : 60_000);

  const scan = async () => {
    setBusy(true);
    setError('');
    try {
      const next = await api.post('/iadeler/tara');
      setState(next);
      if (next.found) await onFound();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  if (!state) return null;

  if (!state.ready) {
    return (
      <section className="strip" aria-label="Geri dönen mailler">
        <ArrowBendUpLeftIcon size={18} weight="bold" aria-hidden="true" className="strip__icon" />
        <p className="strip__text">
          {state.enabled
            ? 'Geri dönen mailleri bulmak için gelen kutusu bilgileri eksik.'
            : 'Geri dönen mailler okunmuyor.'}{' '}
          Gelen kutusunu bağlarsan “böyle bir adres yok” diye dönen mailler burada işaretlenir.
        </p>
        <Button size="sm" onClick={() => go('baglanti')}>
          Gelen kutusunu bağla
        </Button>
      </section>
    );
  }

  const failed = error || (state.ok === false ? state.error : '');
  let text;
  if (busy || state.running) text = 'Gelen kutusu kontrol ediliyor…';
  else if (failed) text = failed;
  else if (!state.lastAt) text = 'Gelen kutusu henüz kontrol edilmedi. Gönderim sürerken 2 dakikada bir kendiliğinden bakılır.';
  else {
    text = `Son kontrol ${fmtTime(state.lastAt)}. `;
    text += state.found ? `${fmtNum(state.found)} yeni geri dönen mail bulundu.` : 'Yeni geri dönen mail yok.';
  }

  return (
    <section className={`strip${failed && !busy ? ' is-error' : ''}`} aria-label="Geri dönen mailler" aria-live="polite">
      <ArrowBendUpLeftIcon size={18} weight="bold" aria-hidden="true" className="strip__icon" />
      <p className="strip__text">
        <span className="strip__host mono">{state.host}</span> {text}
      </p>
      <Button size="sm" icon={EnvelopeOpenIcon} onClick={scan} busy={busy || state.running}>
        {failed ? 'Tekrar dene' : 'Şimdi kontrol et'}
      </Button>
    </section>
  );
}

function Stat({ n, label, tone }) {
  return (
    <span className={`stat stat--${tone}`}>
      <span className="stat__n num">{fmtNum(n)}</span>
      <span className="stat__label">{label}</span>
    </span>
  );
}

function BackLink() {
  return (
    <a className="back" href="#/gonderimler">
      <CaretLeftIcon size={14} weight="bold" aria-hidden="true" />
      Gönderimler
    </a>
  );
}
