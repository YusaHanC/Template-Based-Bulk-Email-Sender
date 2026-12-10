import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  PlugIcon,
  AddressBookIcon,
  FileHtmlIcon,
  PaperPlaneTiltIcon,
  ClockCounterClockwiseIcon,
  StampIcon,
  SunIcon,
  MoonIcon,
  DesktopIcon,
} from '@phosphor-icons/react';
import { api, fmtNum, go, isActiveJob, useInterval, useRoute, useStoredState } from './lib.js';
import { classify, countStatuses } from '../shared/recipients.js';
import { missingVars } from '../shared/template.js';
import Connection from './panels/Connection.jsx';
import Recipients from './panels/Recipients.jsx';
import Template from './panels/Template.jsx';
import Send from './panels/Send.jsx';
import History from './panels/History.jsx';
import JobView from './panels/JobView.jsx';
import { Notice } from './ui.jsx';
import { useTheme } from './theme.js';

const THEMES = [
  ['light', 'Açık', SunIcon],
  ['dark', 'Koyu', MoonIcon],
  ['system', 'Sistem', DesktopIcon],
];

const EMPTY_DRAFT = { subject: '', html: '', attachments: [] };
const SEND_DEFAULTS = { delaySec: 2, perHour: '', perDay: '', testTo: '' };

export default function App() {
  const route = useRoute();
  const [theme, setTheme] = useTheme();
  const [settings, setSettings] = useState(null);
  const [verify, setVerify] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [list, setList] = useStoredState('tp.liste', null);
  const [draft, setDraft] = useStoredState('tp.taslak', EMPTY_DRAFT);
  const [sendOpts, setSendOpts] = useStoredState('tp.gonderim', SEND_DEFAULTS);
  const [jobs, setJobs] = useState([]);

  const refreshJobs = useCallback(async () => {
    try {
      setJobs(await api.get('/gonderimler'));
      setLoadError('');
    } catch (e) {
      setLoadError(e.message);
    }
  }, []);

  useEffect(() => {
    api
      .get('/ayarlar')
      .then(setSettings)
      .catch((e) => setLoadError(e.message));
    refreshJobs();
  }, [refreshJobs]);

  const anyActive = jobs.some((j) => j.status === 'running' || j.status === 'queued');
  useInterval(refreshJobs, anyActive ? 2000 : 15000);

  const classified = useMemo(
    () => (list?.rows && list.emailColumn ? classify(list.rows, list.emailColumn, list.check?.bad) : []),
    [list],
  );
  const counts = useMemo(() => countStatuses(classified), [classified]);
  const missing = useMemo(() => missingVars(list?.columns || [], draft.subject, draft.html), [list, draft.subject, draft.html]);

  const smtpReady = Boolean(settings?.host && (settings.fromEmail || settings.user));
  const listReady = counts.ok > 0;
  const templateReady = Boolean(draft.subject.trim() && draft.html.trim());
  const activeJob = jobs.find(isActiveJob);

  // İlk açılışta eksik ilk adıma git
  useEffect(() => {
    if (route.view || !settings) return;
    go(!smtpReady ? 'baglanti' : !listReady ? 'alicilar' : !templateReady ? 'sablon' : 'gonder');
  }, [route.view, settings, smtpReady, listReady, templateReady]);

  const view = route.view || 'baglanti';

  const nav = [
    {
      id: 'baglanti',
      label: 'Bağlantı',
      icon: PlugIcon,
      status: !settings?.host ? 'Ayarlanmadı' : verify?.ok ? 'Bağlantı doğrulandı' : settings.host,
      done: smtpReady,
    },
    {
      id: 'alicilar',
      label: 'Alıcılar',
      icon: AddressBookIcon,
      status: list ? `${fmtNum(counts.ok)} geçerli adres` : 'Liste yüklenmedi',
      done: listReady,
    },
    {
      id: 'sablon',
      label: 'Şablon',
      icon: FileHtmlIcon,
      status: !templateReady ? 'Konu veya HTML boş' : missing.length ? `${missing.length} değişken eşleşmiyor` : 'Hazır',
      done: templateReady,
      warn: templateReady && missing.length > 0,
    },
    {
      id: 'gonder',
      label: 'Gönder',
      icon: PaperPlaneTiltIcon,
      status: smtpReady && listReady && templateReady ? 'Göndermeye hazır' : 'Önce eksikleri tamamla',
    },
    {
      id: 'gonderimler',
      label: 'Gönderimler',
      icon: ClockCounterClockwiseIcon,
      status: jobs.length ? `${fmtNum(jobs.length)} kayıt` : 'Henüz yok',
      match: ['gonderimler', 'gonderim'],
    },
  ];

  const ctx = {
    settings,
    setSettings,
    verify,
    setVerify,
    list,
    setList,
    classified,
    counts,
    draft,
    setDraft,
    missing,
    sendOpts,
    setSendOpts,
    jobs,
    refreshJobs,
    ready: { smtp: smtpReady, list: listReady, template: templateReady },
  };

  return (
    <div className="shell">
      <aside className="rail">
        <a className="brand" href="#/baglanti">
          <StampIcon size={22} weight="duotone" aria-hidden="true" />
          <span>Toplu Posta</span>
        </a>
        <nav className="rail__nav" aria-label="Bölümler">
          {nav.map((item) => {
            const current = (item.match || [item.id]).includes(view);
            return (
              <a
                key={item.id}
                href={`#/${item.id}`}
                className={`rail__item${current ? ' is-current' : ''}`}
                aria-current={current ? 'page' : undefined}
              >
                <item.icon size={18} weight={current ? 'fill' : 'regular'} aria-hidden="true" />
                <span className="rail__text">
                  <span className="rail__label">{item.label}</span>
                  <span className="rail__status">{item.status}</span>
                </span>
                {item.done !== undefined && (
                  <span
                    className={`rail__mark${item.done ? ' is-done' : ''}${item.warn ? ' is-warn' : ''}`}
                    aria-label={item.done ? 'tamam' : 'eksik'}
                  />
                )}
              </a>
            );
          })}
        </nav>
        <div className="rail__foot">
          {activeJob && <RailJob job={activeJob} />}
          <ThemeSwitch value={theme} onChange={setTheme} />
        </div>
      </aside>

      <main className="main">
        {loadError && (
          <div className="main__alert">
            <Notice tone="error" title="Sunucuyla bağlantı yok">
              {loadError}
            </Notice>
          </div>
        )}
        {view === 'baglanti' && <Connection {...ctx} />}
        {view === 'alicilar' && <Recipients {...ctx} />}
        {view === 'sablon' && <Template {...ctx} />}
        {view === 'gonder' && <Send {...ctx} activeJob={activeJob} />}
        {view === 'gonderimler' && <History jobs={jobs} />}
        {view === 'gonderim' && route.id && <JobView key={route.id} id={route.id} refreshJobs={refreshJobs} />}
      </main>
    </div>
  );
}

function ThemeSwitch({ value, onChange }) {
  return (
    <div className="theme-switch" role="group" aria-label="Tema">
      {THEMES.map(([key, label, Icon]) => (
        <button
          key={key}
          type="button"
          className="theme-switch__opt"
          aria-pressed={value === key}
          title={key === 'system' ? 'Bilgisayarın temasını izle' : `${label} tema`}
          onClick={() => onChange(key)}
        >
          <Icon size={15} weight={value === key ? 'fill' : 'regular'} aria-hidden="true" />
          <span className="theme-switch__label">{label}</span>
        </button>
      ))}
    </div>
  );
}

function RailJob({ job }) {
  const c = job.counts;
  const done = c.sent + (c.bounced || 0) + c.failed;
  const base = done + c.pending;
  const pct = base ? Math.round((done / base) * 100) : 0;
  const label = job.status === 'paused' ? 'Duraklatıldı' : job.status === 'queued' ? 'Sırada' : 'Gönderiliyor';
  return (
    <a className={`rail-job rail-job--${job.status}`} href={`#/gonderim/${job.id}`}>
      <span className="rail-job__top">
        <span>{label}</span>
        <span className="num">%{pct}</span>
      </span>
      <span className="rail-job__subject">{job.subject}</span>
      <span className="rail-job__bar" style={{ '--p': `${pct}%` }} />
      <span className="rail-job__count num">
        {fmtNum(done)} / {fmtNum(base)}
      </span>
    </a>
  );
}
