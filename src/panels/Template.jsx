import { useMemo, useRef, useState } from 'react';
import {
  UploadSimpleIcon,
  PaperclipIcon,
  XIcon,
  CaretLeftIcon,
  CaretRightIcon,
  DesktopIcon,
  DeviceMobileIcon,
  ArrowRightIcon,
  FileHtmlIcon,
} from '@phosphor-icons/react';
import { api, fmtBytes, fmtNum, go } from '../lib.js';
import { Button, Field, Notice, PageHeader, Segmented } from '../ui.jsx';
import { buildLookup, render } from '../../shared/template.js';
import { SAMPLE_HTML, SAMPLE_SUBJECT } from '../sampleTemplate.js';

const MAX_TOTAL = 15 * 1024 * 1024;

export default function Template({ list, classified, draft, setDraft, missing }) {
  const subjectRef = useRef(null);
  const htmlRef = useRef(null);
  const lastFocus = useRef('html');
  const htmlFileRef = useRef(null);
  const attachRef = useRef(null);
  const [device, setDevice] = useState('desktop');
  const [pos, setPos] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [attachError, setAttachError] = useState('');

  const valid = useMemo(() => classified.filter((r) => r.status === 'ok'), [classified]);
  const idx = Math.min(pos, Math.max(valid.length - 1, 0));
  const sample = valid[idx];
  const lookup = useMemo(() => (sample ? buildLookup(sample.data, sample.email) : null), [sample]);

  const previewHtml = lookup ? render(draft.html, lookup, { html: true }) : draft.html;
  const previewSubject = lookup ? render(draft.subject, lookup, { html: false }) : draft.subject;

  const update = (patch) => setDraft((d) => ({ ...d, ...patch }));

  const insertVar = (name) => {
    const token = `{{${name}}}`;
    const target = lastFocus.current === 'subject' ? subjectRef.current : htmlRef.current;
    const key = lastFocus.current === 'subject' ? 'subject' : 'html';
    if (!target) return;
    const start = target.selectionStart ?? target.value.length;
    const end = target.selectionEnd ?? start;
    const next = target.value.slice(0, start) + token + target.value.slice(end);
    update({ [key]: next });
    requestAnimationFrame(() => {
      target.focus();
      target.setSelectionRange(start + token.length, start + token.length);
    });
  };

  const loadHtmlFile = async (file) => {
    if (!file) return;
    const text = await file.text();
    if (draft.html.trim() && !window.confirm('Mevcut HTML şablonun yerine bu dosya yüklensin mi?')) return;
    update({ html: text });
  };

  const loadSample = () => {
    if (draft.html.trim() && !window.confirm('Mevcut şablonun yerine örnek şablon yüklensin mi?')) return;
    update({ html: SAMPLE_HTML, subject: draft.subject || SAMPLE_SUBJECT });
  };

  const addAttachments = async (files) => {
    if (!files?.length) return;
    const total = draft.attachments.reduce((s, a) => s + a.size, 0) + [...files].reduce((s, f) => s + f.size, 0);
    if (total > MAX_TOTAL) {
      setAttachError('Eklerin toplamı 15 MB’ı geçmesin; çoğu sunucu daha büyük mailleri reddeder.');
      return;
    }
    setUploading(true);
    setAttachError('');
    try {
      const form = new FormData();
      for (const f of files) form.append('dosyalar', f);
      const res = await api.upload('/ekler', form);
      setDraft((d) => ({ ...d, attachments: [...d.attachments, ...res.files] }));
    } catch (e) {
      setAttachError(e.message);
    } finally {
      setUploading(false);
    }
  };

  const removeAttachment = async (a) => {
    setDraft((d) => ({ ...d, attachments: d.attachments.filter((x) => x.id !== a.id) }));
    api.del(`/ekler/${a.id}`).catch(() => {});
  };

  const columns = list?.columns || [];
  const totalSize = draft.attachments.reduce((s, a) => s + a.size, 0);

  return (
    <div className="page page--wide">
      <PageHeader title="Şablon">
        Konu ve HTML gövdeyi yaz. <code>{'{{Sütun Adı}}'}</code> yazdığın yerlere her alıcının Excel’deki değeri gelir.
      </PageHeader>

      <div className="composer">
        <section className="composer__edit" aria-label="Şablon düzenleyici">
          <Field label="Konu">
            {(id) => (
              <input
                id={id}
                ref={subjectRef}
                className="input"
                value={draft.subject}
                onChange={(e) => update({ subject: e.target.value })}
                onFocus={() => (lastFocus.current = 'subject')}
                placeholder="Örn. {{Ad}}, size özel teklifimiz"
              />
            )}
          </Field>

          {columns.length > 0 && (
            <div className="vars">
              <span className="vars__label" id="vars-label">
                Değişken ekle
              </span>
              <div className="vars__list" role="group" aria-labelledby="vars-label">
                {columns.map((c) => (
                  <button key={c} type="button" className="chip" onClick={() => insertVar(c)}>
                    {`{{${c}}}`}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="field">
            <div className="field__row">
              <label className="field__label" htmlFor="html-src">
                HTML gövde
              </label>
              <div className="field__tools">
                <Button size="sm" variant="ghost" icon={UploadSimpleIcon} onClick={() => htmlFileRef.current?.click()}>
                  .html yükle
                </Button>
                <Button size="sm" variant="ghost" onClick={loadSample}>
                  Örnek şablon
                </Button>
              </div>
            </div>
            <textarea
              id="html-src"
              ref={htmlRef}
              className="input code"
              value={draft.html}
              onChange={(e) => update({ html: e.target.value })}
              onFocus={() => (lastFocus.current = 'html')}
              spellCheck={false}
              placeholder="<p>Merhaba {{Ad}},</p>"
              rows={20}
            />
            <input
              ref={htmlFileRef}
              type="file"
              accept=".html,.htm,text/html"
              hidden
              onChange={(e) => {
                loadHtmlFile(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </div>

          {missing.length > 0 && (
            <Notice tone="warn" title="Excel’de olmayan değişken">
              {missing.map((m) => `{{${m.label}}}`).join(', ')} listede yok; bu yerler boş kalacak.
              {!list && ' Önce alıcı listesini yükle.'}
            </Notice>
          )}

          <section className="attachments" aria-labelledby="ek-h">
            <div className="field__row">
              <h2 id="ek-h" className="field__label">
                Ekler
              </h2>
              <Button size="sm" icon={PaperclipIcon} onClick={() => attachRef.current?.click()} busy={uploading}>
                Dosya ekle
              </Button>
            </div>
            <input
              ref={attachRef}
              type="file"
              multiple
              hidden
              onChange={(e) => {
                addAttachments(e.target.files);
                e.target.value = '';
              }}
            />
            {draft.attachments.length ? (
              <ul className="attach-list">
                {draft.attachments.map((a) => (
                  <li key={a.id}>
                    <PaperclipIcon size={15} aria-hidden="true" />
                    <span className="attach-list__name">{a.filename}</span>
                    <span className="attach-list__size num">{fmtBytes(a.size)}</span>
                    <button type="button" className="icon-btn" onClick={() => removeAttachment(a)} aria-label={`${a.filename} ekini kaldır`}>
                      <XIcon size={14} weight="bold" />
                    </button>
                  </li>
                ))}
                {draft.attachments.length > 1 && <li className="attach-list__total num">Toplam {fmtBytes(totalSize)}</li>}
              </ul>
            ) : (
              <p className="section__note">Ek yok. Eklediğin dosyalar (PDF vb.) her alıcıya aynı şekilde gider.</p>
            )}
            {attachError && <p className="field__error">{attachError}</p>}
          </section>
        </section>

        <section className="composer__preview" aria-label="Önizleme">
          <div className="preview-bar">
            {valid.length > 0 ? (
              <div className="preview-who">
                <button type="button" className="icon-btn" onClick={() => setPos(Math.max(idx - 1, 0))} disabled={idx === 0} aria-label="Önceki alıcı">
                  <CaretLeftIcon size={16} weight="bold" />
                </button>
                <span className="preview-who__text">
                  <span className="preview-who__email">{sample.email}</span>
                  <span className="preview-who__pos num">
                    {fmtNum(idx + 1)} / {fmtNum(valid.length)}
                  </span>
                </span>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => setPos(Math.min(idx + 1, valid.length - 1))}
                  disabled={idx >= valid.length - 1}
                  aria-label="Sonraki alıcı"
                >
                  <CaretRightIcon size={16} weight="bold" />
                </button>
              </div>
            ) : (
              <span className="preview-who__email muted">Alıcı listesi yok, değişkenler doldurulmadı</span>
            )}
            <Segmented
              label="Önizleme genişliği"
              value={device}
              onChange={setDevice}
              options={[
                { value: 'desktop', icon: DesktopIcon, label: 'Geniş' },
                { value: 'mobile', icon: DeviceMobileIcon, label: 'Telefon' },
              ]}
            />
          </div>

          <div className="envelope">
            <div className="envelope__head">
              <span className="envelope__k">Konu</span>
              <span className="envelope__v">{previewSubject || <span className="muted">Konu yazılmadı</span>}</span>
            </div>
            {draft.html.trim() ? (
              <div className={`frame frame--${device}`}>
                <iframe title="Mail önizlemesi" sandbox="" srcDoc={previewHtml} />
              </div>
            ) : (
              <div className="preview-empty">
                <FileHtmlIcon size={36} weight="duotone" aria-hidden="true" />
                <p>HTML şablonunu sol tarafa yapıştır, bir .html dosyası yükle ya da örnek şablonla başla.</p>
                <Button size="sm" onClick={loadSample}>
                  Örnek şablonu yükle
                </Button>
              </div>
            )}
          </div>
        </section>
      </div>

      {draft.subject.trim() && draft.html.trim() && (
        <div className="page-next">
          <Button variant="primary" icon={ArrowRightIcon} onClick={() => go('gonder')}>
            Gönderime geç
          </Button>
        </div>
      )}
    </div>
  );
}
