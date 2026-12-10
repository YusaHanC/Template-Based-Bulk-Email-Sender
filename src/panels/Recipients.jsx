import { useRef, useState } from 'react';
import { FileXlsIcon, UploadSimpleIcon, DownloadSimpleIcon, TrashIcon, ArrowRightIcon, ListChecksIcon } from '@phosphor-icons/react';
import { api, fmtNum, fmtTime, go } from '../lib.js';
import { Button, Field, Notice, PageHeader, SkeletonRows } from '../ui.jsx';
import { detectEmailColumn } from '../../shared/recipients.js';

const SHOW = 200;
const STATUS_LABEL = { ok: 'Geçerli', duplicate: 'Mükerrer', invalid: 'Geçersiz', blocked: 'Ulaşılamaz' };

export default function Recipients({ list, setList, classified, counts }) {
  const inputRef = useRef(null);
  const fileRef = useRef(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [drag, setDrag] = useState(false);
  const [filter, setFilter] = useState('all');
  const [checking, setChecking] = useState(false);
  const [checkError, setCheckError] = useState('');

  // Mail almayan alan adları ve daha önce "adres yok" diye dönmüş adresler
  const checkAddresses = async () => {
    setChecking(true);
    setCheckError('');
    try {
      const emails = [...new Set(classified.filter((r) => r.status === 'ok' || r.status === 'blocked').map((r) => r.email))];
      const res = await api.post('/alicilar/kontrol', { emails });
      setList((l) => (l ? { ...l, check: res } : l));
    } catch (e) {
      setCheckError(e.message);
    } finally {
      setChecking(false);
    }
  };

  const read = async (file, sheet) => {
    if (!file) return;
    if (!/\.(xlsx|xlsm|xls|csv|txt|ods)$/i.test(file.name)) {
      setError('Bu dosya türü desteklenmiyor. .xlsx, .xls veya .csv seç.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const form = new FormData();
      form.append('dosya', file);
      if (sheet) form.append('sayfa', sheet);
      const res = await api.upload('/alicilar/oku', form);
      if (!res.columns.length) throw new Error('Dosyada veri bulunamadı. İlk satırda sütun başlıkları olmalı.');
      fileRef.current = file;
      setFilter('all');
      setList(res);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  const onDrop = (e) => {
    e.preventDefault();
    setDrag(false);
    read(e.dataTransfer.files?.[0]);
  };

  const picker = (
    <input
      ref={inputRef}
      type="file"
      accept=".xlsx,.xlsm,.xls,.csv,.txt,.ods"
      hidden
      onChange={(e) => {
        read(e.target.files?.[0]);
        e.target.value = '';
      }}
    />
  );

  const dropProps = {
    onDragOver: (e) => {
      e.preventDefault();
      setDrag(true);
    },
    onDragLeave: () => setDrag(false),
    onDrop,
  };

  if (!list || loading) {
    return (
      <div className="page">
        <PageHeader title="Alıcılar">Mail gidecek kişilerin listesini Excel veya CSV olarak yükle.</PageHeader>
        {error && <Notice tone="error" title="Dosya okunamadı">{error}</Notice>}
        {loading ? (
          <div className="card">
            <SkeletonRows rows={8} cols={5} />
          </div>
        ) : (
          <div className={`dropzone${drag ? ' is-drag' : ''}`} {...dropProps}>
            <FileXlsIcon size={40} weight="duotone" aria-hidden="true" className="dropzone__icon" />
            <p className="dropzone__title">Excel dosyasını buraya sürükle</p>
            <p className="dropzone__text">
              .xlsx, .xls veya .csv. İlk satır sütun başlıkları olmalı; e-posta sütunu kendiliğinden bulunur, diğer sütunlar şablonda değişken olur.
            </p>
            <div className="dropzone__actions">
              <Button variant="primary" icon={UploadSimpleIcon} onClick={() => inputRef.current?.click()}>
                Dosya seç
              </Button>
              <a className="btn btn--ghost" href="/api/ornek/alicilar.xlsx" download>
                <DownloadSimpleIcon size={16} weight="bold" aria-hidden="true" />
                <span>Örnek liste indir</span>
              </a>
            </div>
            {picker}
          </div>
        )}
      </div>
    );
  }

  const rows = filter === 'all' ? classified : classified.filter((r) => r.status === filter);
  const visibleCols = list.columns;
  const changeEmailColumn = (col) => setList({ ...list, emailColumn: col });

  return (
    <div className={`page${drag ? ' is-drag-page' : ''}`} {...dropProps}>
      <PageHeader
        title="Alıcılar"
        actions={
          <>
            <Button icon={UploadSimpleIcon} onClick={() => inputRef.current?.click()}>
              Başka dosya
            </Button>
            <Button variant="ghost" icon={TrashIcon} onClick={() => setList(null)} aria-label="Listeyi kaldır">
              Kaldır
            </Button>
          </>
        }
      >
        <span className="file-name">{list.fileName}</span> dosyasından {fmtNum(list.rows.length)} satır okundu.
      </PageHeader>
      {picker}
      {error && <Notice tone="error" title="Dosya okunamadı">{error}</Notice>}
      {list.truncated && <Notice tone="warn" title="Liste kısaltıldı">Dosyada 50.000'den fazla satır var; ilk 50.000 satır alındı.</Notice>}

      <div className="toolbar">
        <Field label="E-posta sütunu" className="toolbar__field">
          {(id) => (
            <select id={id} className="input" value={list.emailColumn || ''} onChange={(e) => changeEmailColumn(e.target.value)}>
              {!list.emailColumn && <option value="">Seç…</option>}
              {list.columns.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          )}
        </Field>
        {list.sheets.length > 1 && (
          <Field label="Sayfa" className="toolbar__field">
            {(id) => (
              <select
                id={id}
                className="input"
                value={list.sheet}
                onChange={(e) => (fileRef.current ? read(fileRef.current, e.target.value) : setError('Sayfa değiştirmek için dosyayı yeniden seç.'))}
              >
                {list.sheets.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            )}
          </Field>
        )}
        {list.emailColumn && (
          <div className="tally" role="group" aria-label="Liste özeti">
            {[
              ['all', 'Tümü', classified.length],
              ['ok', 'Geçerli', counts.ok],
              ['duplicate', 'Mükerrer', counts.duplicate],
              ['invalid', 'Geçersiz', counts.invalid],
              ...(list.check ? [['blocked', 'Ulaşılamaz', counts.blocked]] : []),
            ].map(([key, label, n]) => (
              <button
                key={key}
                type="button"
                className={`tally__item tally__item--${key}`}
                aria-pressed={filter === key}
                onClick={() => setFilter(key)}
              >
                <span className="tally__n num">{fmtNum(n)}</span>
                <span className="tally__label">{label}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {list.emailColumn && counts.ok + counts.blocked > 0 && (
        <AddressCheck check={list.check} checking={checking} error={checkError} onCheck={checkAddresses} blocked={counts.blocked} onShow={() => setFilter('blocked')} />
      )}

      {!list.emailColumn ? (
        <Notice tone="warn" title="E-posta sütunu bulunamadı">
          Hangi sütunda mail adresleri olduğunu yukarıdan seç. Önerilen: {detectEmailColumn(list.columns, list.rows) || 'yok'}.
        </Notice>
      ) : counts.ok === 0 ? (
        <Notice tone="error" title="Geçerli adres yok">Seçilen sütunda geçerli e-posta adresi bulunamadı. Doğru sütunu seçtiğinden emin ol.</Notice>
      ) : (
        (counts.duplicate > 0 || counts.invalid > 0 || counts.blocked > 0) && (
          <p className="section__note">Mükerrer, geçersiz ve ulaşılamaz satırlara mail gönderilmez; raporda “atlandı” olarak görünürler.</p>
        )
      )}

      <div className="table-wrap card">
        <table className="table">
          <thead>
            <tr>
              <th className="col-n">#</th>
              {visibleCols.map((c) => (
                <th key={c} className={c === list.emailColumn ? 'is-key' : undefined}>
                  {c}
                </th>
              ))}
              <th>Durum</th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, SHOW).map((r) => (
              <tr key={r.index} className={r.status !== 'ok' ? `is-${r.status}` : undefined}>
                <td className="col-n num">{r.index + 1}</td>
                {visibleCols.map((c) => (
                  <td key={c} className={c === list.emailColumn ? 'cell-email' : undefined}>
                    {r.data[c]}
                  </td>
                ))}
                <td>
                  <span className={`row-status row-status--${r.status}`} title={r.reason}>
                    {STATUS_LABEL[r.status]}
                  </span>
                  {r.status === 'blocked' && <span className="row-why">{r.reason}</span>}
                </td>
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td colSpan={visibleCols.length + 2} className="table__empty">
                  Bu filtrede satır yok.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {rows.length > SHOW && (
        <p className="section__note">
          İlk {SHOW} satır gösteriliyor ({fmtNum(rows.length)} satırın tamamı gönderime dahil).
        </p>
      )}

      {counts.ok > 0 && (
        <div className="page-next">
          <Button variant="primary" icon={ArrowRightIcon} onClick={() => go('sablon')}>
            Şablona geç
          </Button>
        </div>
      )}
    </div>
  );
}

function AddressCheck({ check, checking, error, onCheck, blocked, onShow }) {
  let text;
  if (checking) text = 'Alan adları ve geçmiş iadeler kontrol ediliyor…';
  else if (error) text = error;
  else if (!check) text = 'Göndermeden önce adresleri kontrol et: mail almayan alan adlarını ve daha önce “böyle bir adres yok” diye geri dönmüş adresleri bulur.';
  else {
    text = `${fmtTime(check.at)} kontrolü: ${fmtNum(check.domains)} alan adı tarandı. `;
    text += blocked
      ? `${fmtNum(blocked)} adrese ulaşılamaz (${fmtNum(check.deadDomain)} mail almayan alan adı, ${fmtNum(check.blocked)} daha önce geri dönmüş); bunlara mail gönderilmeyecek.`
      : 'Sorunlu adres bulunmadı.';
    if (check.unknownDomains) text += ` ${fmtNum(check.unknownDomains)} alan adına şu an ulaşılamadı; onlar gönderim sırasında tekrar denenir.`;
  }
  const tone = error ? ' is-error' : check && blocked ? ' is-warn' : '';
  return (
    <section className={`strip${tone}`} aria-label="Adres kontrolü" aria-live="polite">
      <ListChecksIcon size={18} weight="bold" aria-hidden="true" className="strip__icon" />
      <p className="strip__text">{text}</p>
      <div className="strip__actions">
        {check && blocked > 0 && (
          <Button size="sm" variant="ghost" onClick={onShow}>
            Göster
          </Button>
        )}
        <Button size="sm" variant={check ? 'secondary' : 'primary'} icon={ListChecksIcon} onClick={onCheck} busy={checking}>
          {check ? 'Tekrar kontrol et' : 'Adresleri kontrol et'}
        </Button>
      </div>
    </section>
  );
}
