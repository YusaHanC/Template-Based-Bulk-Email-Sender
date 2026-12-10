import { useMemo, useState } from 'react';
import { PaperPlaneTiltIcon, FlaskIcon, CheckIcon, XIcon, ArrowRightIcon, GaugeIcon } from '@phosphor-icons/react';
import { api, estimateSeconds, fmtBytes, fmtDuration, fmtNum, go } from '../lib.js';
import { Button, ConfirmDialog, Field, Notice, PageHeader } from '../ui.jsx';
import { buildLookup, render } from '../../shared/template.js';
import { isYandex } from '../../shared/mailhost.js';

// Yandex olmayan adreslere ya da kısa sürede çok benzer mail gönderen hesabı 24 saat kilitliyor
const YANDEX_SAFE = { delaySec: 20, perHour: 100, perDay: 500 };

export default function Send({ settings, list, classified, counts, draft, missing, sendOpts, setSendOpts, ready, refreshJobs, activeJob }) {
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState(null);
  const [confirm, setConfirm] = useState(false);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState('');

  const first = useMemo(() => classified.find((r) => r.status === 'ok'), [classified]);
  const allReady = ready.smtp && ready.list && ready.template;
  const delay = Number(String(sendOpts.delaySec).replace(',', '.'));
  const perHour = Number(sendOpts.perHour) || 0;
  const perDay = Number(sendOpts.perDay) || 0;
  const yandex = isYandex(settings?.host);
  const yandexApplied = delay >= YANDEX_SAFE.delaySec && perHour > 0 && perHour <= YANDEX_SAFE.perHour && perDay > 0 && perDay <= YANDEX_SAFE.perDay;
  const delayError = !Number.isFinite(delay) || delay < 0 || delay > 600 ? '0 ile 600 saniye arası bir değer gir.' : '';
  const eta = estimateSeconds(counts.ok, delay, perHour, undefined, perDay);
  const skipped = counts.duplicate + counts.invalid + (counts.blocked || 0);

  const setOpt = (key) => (e) => setSendOpts((o) => ({ ...o, [key]: e.target.value }));

  const sendTest = async () => {
    const to = String(sendOpts.testTo || '').trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
      setTestResult({ ok: false, error: 'Geçerli bir test adresi gir.' });
      return;
    }
    setTesting(true);
    setTestResult(null);
    try {
      setTestResult(
        await api.post('/test-mail', {
          to,
          subject: draft.subject,
          html: draft.html,
          data: first?.data || {},
          attachments: draft.attachments,
        }),
      );
    } catch (e) {
      setTestResult({ ok: false, error: e.message });
    } finally {
      setTesting(false);
    }
  };

  const start = async () => {
    setStarting(true);
    setStartError('');
    try {
      const job = await api.post('/gonderimler', {
        subject: draft.subject,
        html: draft.html,
        rows: list.rows,
        emailColumn: list.emailColumn,
        attachments: draft.attachments,
        delaySec: delay,
        perHour,
        perDay,
      });
      await refreshJobs();
      setConfirm(false);
      go('gonderim', job.id);
    } catch (e) {
      setStartError(e.message);
      setConfirm(false);
    } finally {
      setStarting(false);
    }
  };

  const checks = [
    { ok: ready.smtp, label: 'SMTP bağlantısı', detail: ready.smtp ? settings.host : 'Ayarlanmadı', view: 'baglanti' },
    {
      ok: ready.list,
      label: 'Alıcı listesi',
      detail: list ? `${fmtNum(counts.ok)} geçerli adres` : 'Yüklenmedi',
      view: 'alicilar',
    },
    { ok: ready.template, label: 'Konu ve HTML şablon', detail: ready.template ? 'Yazıldı' : 'Eksik', view: 'sablon' },
  ];

  const fromLabel = settings?.fromName
    ? `${settings.fromName} <${settings.fromEmail || settings.user}>`
    : settings?.fromEmail || settings?.user || '';

  return (
    <div className="page page--narrow">
      <PageHeader title="Gönder">Göndermeden önce özeti kontrol et, kendine bir test maili at, sonra başlat.</PageHeader>

      {activeJob && (
        <Notice
          tone="info"
          title={activeJob.status === 'paused' ? 'Duraklatılmış bir gönderim var' : 'Şu anda bir gönderim sürüyor'}
          action={
            <Button size="sm" icon={ArrowRightIcon} onClick={() => go('gonderim', activeJob.id)}>
              Aç
            </Button>
          }
        >
          “{activeJob.subject}” gönderimi devam ediyor. Yeni bir gönderim başlatırsan o bittikten sonra sırayla gider.
        </Notice>
      )}

      {!allReady && (
        <section className="section" aria-labelledby="eks-h">
          <h2 id="eks-h" className="section__title">Eksikler</h2>
          <ul className="checks">
            {checks.map((c) => (
              <li key={c.label} className={c.ok ? 'is-ok' : 'is-missing'}>
                {c.ok ? <CheckIcon size={16} weight="bold" aria-label="tamam" /> : <XIcon size={16} weight="bold" aria-label="eksik" />}
                <span className="checks__label">{c.label}</span>
                <span className="checks__detail">{c.detail}</span>
                {!c.ok && (
                  <a className="link" href={`#/${c.view}`}>
                    Tamamla
                  </a>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {allReady && (
        <section className="section" aria-labelledby="ozet-h">
          <h2 id="ozet-h" className="section__title">Özet</h2>
          <dl className="summary">
            <div>
              <dt>Gönderen</dt>
              <dd>{fromLabel}</dd>
            </div>
            <div>
              <dt>Konu</dt>
              <dd>
                {first ? render(draft.subject, buildLookup(first.data, first.email), { html: false }) : draft.subject}
                <span className="summary__sub">ilk alıcı için</span>
              </dd>
            </div>
            <div>
              <dt>Alıcılar</dt>
              <dd>
                <strong className="num">{fmtNum(counts.ok)}</strong> kişi
                {skipped > 0 && (
                  <span className="summary__sub">
                    {fmtNum(skipped)} satır atlanacak ({fmtNum(counts.duplicate)} mükerrer, {fmtNum(counts.invalid)} geçersiz
                    {counts.blocked ? `, ${fmtNum(counts.blocked)} ulaşılamaz` : ''})
                  </span>
                )}
                {!list?.check && (
                  <span className="summary__sub">
                    Adresler henüz kontrol edilmedi.{' '}
                    <a className="link" href="#/alicilar">
                      Kontrol et
                    </a>
                  </span>
                )}
              </dd>
            </div>
            <div>
              <dt>Ekler</dt>
              <dd>{draft.attachments.length ? draft.attachments.map((a) => `${a.filename} (${fmtBytes(a.size)})`).join(', ') : 'Yok'}</dd>
            </div>
          </dl>
          {missing.length > 0 && (
            <Notice tone="warn" title="Eşleşmeyen değişken var">
              {missing.map((m) => `{{${m.label}}}`).join(', ')} Excel’de bulunmadığı için boş gidecek.
            </Notice>
          )}
        </section>
      )}

      <section className="section form-grid" aria-labelledby="hiz-h">
        <h2 id="hiz-h" className="section__title span-all">Hız</h2>
        {yandex && (
          <div className="span-all">
            <Notice
              tone={yandexApplied ? 'ok' : 'warn'}
              title={yandexApplied ? 'Yandex için güvenli hız ayarlı' : 'Yandex için hızı düşür'}
              action={
                !yandexApplied && (
                  <Button size="sm" icon={GaugeIcon} onClick={() => setSendOpts((o) => ({ ...o, ...YANDEX_SAFE }))}>
                    Önerileni uygula
                  </Button>
                )
              }
            >
              Yandex olmayan adreslere ya da kısa sürede çok sayıda benzer maile gönderen hesabı 24 saat kilitliyor; kilitliyken denersen süre uzuyor. Önerilen: mailler arası{' '}
              {YANDEX_SAFE.delaySec} saniye, saatte en fazla {YANDEX_SAFE.perHour}, günde en fazla {YANDEX_SAFE.perDay} mail.
            </Notice>
          </div>
        )}
        <Field label="Mailler arası bekleme (saniye)" error={delayError} hint="Kişisel hesaplarda (Gmail, Yandex) 15-30 saniye daha güvenli.">
          {(id) => <input id={id} className="input num" inputMode="decimal" value={sendOpts.delaySec} onChange={setOpt('delaySec')} />}
        </Field>
        <Field label="Saatlik üst sınır" hint="Boş bırakırsan sınır yok.">
          {(id) => <input id={id} className="input num" inputMode="numeric" value={sendOpts.perHour} onChange={setOpt('perHour')} placeholder="Örn. 100" />}
        </Field>
        <Field label="Günlük üst sınır" hint="Dolunca ertesi gün kendiliğinden devam eder.">
          {(id) => <input id={id} className="input num" inputMode="numeric" value={sendOpts.perDay ?? ''} onChange={setOpt('perDay')} placeholder="Örn. 500" />}
        </Field>
        {allReady && !delayError && (
          <p className="estimate span-all">
            Tahmini süre: <strong>{fmtDuration(eta)}</strong> ({fmtNum(counts.ok)} mail)
          </p>
        )}
      </section>

      <section className="section" aria-labelledby="test-h">
        <h2 id="test-h" className="section__title">Test maili</h2>
        <p className="section__note">Listedeki ilk alıcının bilgileriyle doldurulur, konunun başına [TEST] eklenir.</p>
        <div className="inline-form">
          <Field label="Test adresi" className="inline-form__field">
            {(id) => (
              <input
                id={id}
                className="input"
                type="email"
                value={sendOpts.testTo}
                onChange={setOpt('testTo')}
                placeholder={settings?.fromEmail || 'sen@firma.com'}
                spellCheck={false}
                onKeyDown={(e) => e.key === 'Enter' && ready.smtp && ready.template && sendTest()}
              />
            )}
          </Field>
          <Button icon={FlaskIcon} onClick={sendTest} busy={testing} disabled={!ready.smtp || !ready.template}>
            Test gönder
          </Button>
        </div>
        <div aria-live="polite">
          {testResult?.ok && <Notice tone="ok" title="Test maili gönderildi">{testResult.message} Gelen kutunu (ve spam klasörünü) kontrol et.</Notice>}
          {testResult && !testResult.ok && <Notice tone="error" title="Test maili gönderilemedi">{testResult.error}</Notice>}
        </div>
      </section>

      {startError && <Notice tone="error" title="Gönderim başlatılamadı">{startError}</Notice>}

      <div className="launch">
        <Button variant="primary" size="lg" icon={PaperPlaneTiltIcon} disabled={!allReady || Boolean(delayError)} onClick={() => setConfirm(true)}>
          Gönderimi başlat
        </Button>
        {allReady && <span className="launch__note">{fmtNum(counts.ok)} alıcı</span>}
      </div>

      <ConfirmDialog
        open={confirm}
        title="Gönderim başlasın mı?"
        confirmLabel={`${fmtNum(counts.ok)} maili gönder`}
        onConfirm={start}
        onClose={() => !starting && setConfirm(false)}
        busy={starting}
      >
        <p>
          <strong className="num">{fmtNum(counts.ok)}</strong> alıcıya “{draft.subject}” konulu mail gönderilecek
          {draft.attachments.length ? `, ${draft.attachments.length} ek ile` : ''}.
        </p>
        <p className="muted">İstediğin an duraklatabilir veya iptal edebilirsin. Gönderilmiş mailler geri alınamaz.</p>
      </ConfirmDialog>
    </div>
  );
}
