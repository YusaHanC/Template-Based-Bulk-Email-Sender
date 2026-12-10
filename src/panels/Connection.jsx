import { useEffect, useState } from 'react';
import { PlugIcon, FloppyDiskIcon, EnvelopeOpenIcon } from '@phosphor-icons/react';
import { api, go } from '../lib.js';
import { Button, Field, Notice, PageHeader, Segmented } from '../ui.jsx';
import { guessImapHost } from '../../shared/mailhost.js';

const IMAP_AUTO = { imapHost: '', imapPort: 993, imapSecurity: 'ssl' };

const PRESETS = {
  gmail: {
    label: 'Gmail',
    values: { host: 'smtp.gmail.com', port: 587, security: 'starttls', ...IMAP_AUTO },
    hint: 'Google hesabında 2 adımlı doğrulamayı açıp "Uygulama şifresi" oluştur; normal şifre çalışmaz. Gmail günde yaklaşık 500 alıcıya izin verir.',
  },
  yandex: {
    label: 'Yandex',
    values: { host: 'smtp.yandex.com', port: 465, security: 'ssl', ...IMAP_AUTO },
    hint: 'Yandex Posta → Ayarlar → E-posta programları bölümünde "IMAP ile" seçeneğini aç. Sonra Yandex ID → Uygulama şifreleri\'nden "Posta" türünde bir şifre oluşturup buraya yaz. Aynı şifre geri dönen mailleri okumak için de kullanılır.',
  },
  hosting: {
    label: 'Hosting / cPanel',
    values: { host: 'mail.alanadin.com', port: 465, security: 'ssl', ...IMAP_AUTO },
    hint: 'Alan adına bağlı mail hesabı. Host genelde mail.alanadin.com olur; "alanadin.com" kısmını kendi alan adınla değiştir.',
  },
  deneme: {
    label: 'Deneme sunucusu',
    values: { host: '127.0.0.1', port: 2525, security: 'none', user: 'deneme', imapHost: '127.0.0.1', imapPort: 1143, imapSecurity: 'none' },
    hint: 'Gerçek mail göndermez. Ayrı bir pencerede deneme-smtp.bat dosyasını çalıştır; kullanıcı adı ve şifre "deneme". Adresinde "yok", "spam" veya "dolu" geçenler sonradan geri döner, "iade" geçenler hemen reddedilir.',
  },
};

const IMAP_SECURITY = [
  { value: 'ssl', label: 'SSL/TLS (993)' },
  { value: 'starttls', label: 'STARTTLS (143)' },
  { value: 'none', label: 'Yok' },
];

const SECURITY = [
  { value: 'ssl', label: 'SSL/TLS (465)' },
  { value: 'starttls', label: 'STARTTLS (587)' },
  { value: 'none', label: 'Yok' },
];

function guessPreset(s) {
  if (!s?.host) return 'gmail';
  return Object.entries(PRESETS).find(([, p]) => p.values.host === s.host)?.[0] || 'ozel';
}

export default function Connection({ settings, setSettings, verify, setVerify }) {
  const [form, setForm] = useState(null);
  const [pass, setPass] = useState('');
  const [preset, setPreset] = useState('gmail');
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [saved, setSaved] = useState(null);
  const [errors, setErrors] = useState({});
  const [imapTesting, setImapTesting] = useState(false);
  const [imapVerify, setImapVerify] = useState(null);

  useEffect(() => {
    if (settings && !form) {
      // İlk kurulumda seçili sağlayıcının değerleri doldurulmuş gelsin
      setForm(settings.host ? settings : { ...settings, ...PRESETS.gmail.values });
      setPreset(guessPreset(settings));
    }
  }, [settings, form]);

  if (!form) return <PageHeader title="Bağlantı">SMTP ayarları yükleniyor…</PageHeader>;

  const set = (key) => (e) => {
    const value = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    setForm((f) => {
      const next = { ...f, [key]: value };
      // Güvenlik değişince standart portu öner
      if (key === 'security') {
        if (value === 'ssl' && Number(f.port) === 587) next.port = 465;
        if (value === 'starttls' && Number(f.port) === 465) next.port = 587;
      }
      if (key === 'imapSecurity') {
        if (value === 'ssl' && Number(f.imapPort) === 143) next.imapPort = 993;
        if (value !== 'ssl' && Number(f.imapPort) === 993) next.imapPort = 143;
      }
      return next;
    });
    setSaved(null);
    setImapVerify(null);
    setErrors((er) => ({ ...er, [key]: undefined }));
  };

  const applyPreset = (key) => {
    setPreset(key);
    if (PRESETS[key]) setForm((f) => ({ ...f, ...PRESETS[key].values }));
    setSaved(null);
  };

  const validate = () => {
    const er = {};
    if (!String(form.host).trim()) er.host = 'Host gerekli.';
    const port = Number(form.port);
    if (!Number.isInteger(port) || port < 1 || port > 65535) er.port = '1 ile 65535 arası bir port gir.';
    const from = String(form.fromEmail || form.user || '').trim();
    if (!from) er.fromEmail = 'Gönderen adresi gerekli (veya kullanıcı adı bir e-posta olmalı).';
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(from)) er.fromEmail = 'Geçerli bir e-posta adresi gir.';
    if (form.imapEnabled) {
      const ip = Number(form.imapPort);
      if (!Number.isInteger(ip) || ip < 1 || ip > 65535) er.imapPort = '1 ile 65535 arası bir port gir.';
    }
    setErrors(er);
    return !Object.keys(er).length;
  };

  const save = async () => {
    if (!validate()) return null;
    setSaving(true);
    try {
      const body = { ...form, fromEmail: form.fromEmail || form.user };
      if (pass) body.pass = pass;
      const next = await api.put('/ayarlar', body);
      setSettings(next);
      setForm(next);
      setPass('');
      setSaved({ ok: true });
      setVerify(null);
      return next;
    } catch (e) {
      setSaved({ ok: false, error: e.message });
      return null;
    } finally {
      setSaving(false);
    }
  };

  const test = async () => {
    const ok = await save();
    if (!ok) return;
    setTesting(true);
    setVerify(null);
    try {
      setVerify(await api.post('/ayarlar/test'));
    } catch (e) {
      setVerify({ ok: false, error: e.message });
    } finally {
      setTesting(false);
    }
  };

  const testInbox = async () => {
    const ok = await save();
    if (!ok) return;
    setImapTesting(true);
    setImapVerify(null);
    try {
      setImapVerify(await api.post('/ayarlar/imap-test'));
    } catch (e) {
      setImapVerify({ ok: false, error: e.message });
    } finally {
      setImapTesting(false);
    }
  };

  const presetInfo = PRESETS[preset];
  const imapGuess = guessImapHost(form.host);
  const quiet = !verify && !testing && !imapVerify && !imapTesting;

  return (
    <div className="page page--narrow">
      <PageHeader title="Bağlantı">Maillerin hangi SMTP sunucusu üzerinden gideceğini ayarla. Ayarlar yalnızca bu bilgisayarda saklanır.</PageHeader>

      <section className="section" aria-labelledby="sag-h">
        <h2 id="sag-h" className="section__title">Sağlayıcı</h2>
        <Segmented
          label="Sağlayıcı"
          value={preset}
          onChange={applyPreset}
          options={[...Object.entries(PRESETS).map(([value, p]) => ({ value, label: p.label })), { value: 'ozel', label: 'Diğer' }]}
        />
        {presetInfo && <p className="section__note">{presetInfo.hint}</p>}
      </section>

      <form
        className="section form-grid"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
        aria-labelledby="sun-h"
      >
        <h2 id="sun-h" className="section__title span-all">Sunucu</h2>
        <Field label="Host" error={errors.host} className="span-2">
          {(id) => <input id={id} className="input" value={form.host} onChange={set('host')} placeholder="smtp.ornek.com" autoComplete="off" spellCheck={false} />}
        </Field>
        <Field label="Port" error={errors.port}>
          {(id) => <input id={id} className="input num" inputMode="numeric" value={form.port} onChange={set('port')} />}
        </Field>
        <Field label="Güvenlik" className="span-all">
          {(id) => (
            <select id={id} className="input" value={form.security} onChange={set('security')}>
              {SECURITY.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          )}
        </Field>

        <Field label="Kullanıcı adı" hint="Genelde mail adresinin kendisi.">
          {(id) => <input id={id} className="input" value={form.user} onChange={set('user')} autoComplete="off" spellCheck={false} />}
        </Field>
        <Field
          label="Şifre"
          className="span-2"
          hint={settings.hasPassword ? 'Kayıtlı bir şifre var. Değiştirmek istemiyorsan boş bırak.' : 'Uygulama şifresi gerekiyorsa onu yaz.'}
        >
          {(id) => (
            <input
              id={id}
              className="input"
              type="password"
              value={pass}
              onChange={(e) => {
                setPass(e.target.value);
                setSaved(null);
              }}
              placeholder={settings.hasPassword ? '••••••••  (kayıtlı)' : ''}
              autoComplete="new-password"
            />
          )}
        </Field>

        <h2 className="section__title span-all section__title--gap">Gönderen</h2>
        <Field label="Gönderen adı" hint="Alıcının gelen kutusunda görünen isim.">
          {(id) => <input id={id} className="input" value={form.fromName} onChange={set('fromName')} placeholder="Firma Adı" />}
        </Field>
        <Field label="Gönderen e-posta" error={errors.fromEmail} className="span-2">
          {(id) => (
            <input id={id} className="input" type="email" value={form.fromEmail} onChange={set('fromEmail')} placeholder={form.user || 'bilgi@firma.com'} spellCheck={false} />
          )}
        </Field>
        <Field label="Yanıt adresi (isteğe bağlı)" hint="Alıcı “Yanıtla” dediğinde bu adrese yazar." className="span-all">
          {(id) => <input id={id} className="input" type="email" value={form.replyTo} onChange={set('replyTo')} spellCheck={false} />}
        </Field>

        <h2 className="section__title span-all section__title--gap">Geri dönen mailler</h2>
        <p className="section__note span-all">
          Karşı sunucu maili sonradan reddederse sağlayıcın sana “gönderilmedi” maili yollar. Bot bunları gelen kutundan okur, olmayan adresleri işaretler ve onlara bir daha
          göndermez. Hiçbir maili silmez ya da okundu yapmaz.
        </p>
        <label className="check span-all">
          <input type="checkbox" checked={Boolean(form.imapEnabled)} onChange={set('imapEnabled')} />
          <span>Gelen kutusundan geri dönen mailleri oku</span>
        </label>
        {form.imapEnabled && (
          <>
            <Field
              label="Gelen kutusu (IMAP) sunucusu"
              className="span-2"
              hint={form.imapHost ? 'Kullanıcı adı ve şifre yukarıdakilerle aynı.' : `Boş bırakırsan ${imapGuess || 'SMTP host\'u'} kullanılır.`}
            >
              {(id) => (
                <input id={id} className="input" value={form.imapHost || ''} onChange={set('imapHost')} placeholder={imapGuess || 'imap.ornek.com'} autoComplete="off" spellCheck={false} />
              )}
            </Field>
            <Field label="Port" error={errors.imapPort}>
              {(id) => <input id={id} className="input num" inputMode="numeric" value={form.imapPort} onChange={set('imapPort')} />}
            </Field>
            <Field label="Güvenlik" className="span-all">
              {(id) => (
                <select id={id} className="input" value={form.imapSecurity || 'ssl'} onChange={set('imapSecurity')}>
                  {IMAP_SECURITY.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          </>
        )}

        <details className="advanced span-all">
          <summary>Gelişmiş</summary>
          <label className="check">
            <input type="checkbox" checked={Boolean(form.allowSelfSigned)} onChange={set('allowSelfSigned')} />
            <span>Kendinden imzalı SSL sertifikasına izin ver (bazı hosting sunucuları için)</span>
          </label>
        </details>

        <div className="form-actions span-all">
          <Button variant="primary" icon={PlugIcon} onClick={test} busy={testing}>
            Kaydet ve test et
          </Button>
          {form.imapEnabled && (
            <Button icon={EnvelopeOpenIcon} onClick={testInbox} busy={imapTesting}>
              Gelen kutusunu test et
            </Button>
          )}
          <Button type="submit" icon={FloppyDiskIcon} busy={saving && !testing && !imapTesting}>
            Sadece kaydet
          </Button>
        </div>

        <div className="span-all" aria-live="polite">
          {saved?.ok && quiet && <Notice tone="ok" title="Ayarlar kaydedildi." />}
          {saved && !saved.ok && <Notice tone="error" title="Kaydedilemedi">{saved.error}</Notice>}
          {testing && <Notice tone="info" title="Sunucuya bağlanılıyor…">Bu işlem 20 saniye kadar sürebilir.</Notice>}
          {verify?.ok && (
            <Notice tone="ok" title="Bağlantı başarılı" action={<Button size="sm" onClick={() => go('alicilar')}>Alıcılara geç</Button>}>
              {verify.message}
            </Notice>
          )}
          {verify && !verify.ok && <Notice tone="error" title="Bağlanılamadı">{verify.error}</Notice>}
          {imapTesting && <Notice tone="info" title="Gelen kutusuna bağlanılıyor…" />}
          {imapVerify?.ok && <Notice tone="ok" title="Gelen kutusu bağlandı">{imapVerify.message}</Notice>}
          {imapVerify && !imapVerify.ok && <Notice tone="error" title="Gelen kutusuna bağlanılamadı">{imapVerify.error}</Notice>}
        </div>
      </form>
    </div>
  );
}
