import { ClockCounterClockwiseIcon } from '@phosphor-icons/react';
import { fmtDate, fmtNum, go } from '../lib.js';
import { PageHeader } from '../ui.jsx';

export const STATUS_TEXT = {
  queued: 'Sırada',
  running: 'Gönderiliyor',
  paused: 'Duraklatıldı',
  done: 'Tamamlandı',
  cancelled: 'İptal edildi',
};

export default function History({ jobs }) {
  return (
    <div className="page">
      <PageHeader title="Gönderimler">Başlattığın tüm gönderimler. Bir satıra tıklayınca alıcı alıcı sonuçlarını görürsün.</PageHeader>
      {!jobs.length ? (
        <div className="empty">
          <ClockCounterClockwiseIcon size={36} weight="duotone" aria-hidden="true" />
          <p className="empty__title">Henüz gönderim yok</p>
          <p>Bağlantı, alıcılar ve şablon hazır olduğunda Gönder bölümünden ilk gönderimini başlat.</p>
          <a className="btn btn--secondary" href="#/gonder">
            <span>Gönder bölümüne git</span>
          </a>
        </div>
      ) : (
        <div className="table-wrap card">
          <table className="table table--click">
            <thead>
              <tr>
                <th>Tarih</th>
                <th>Konu</th>
                <th>Durum</th>
                <th className="t-right">Gönderildi</th>
                <th className="t-right">Ulaşmadı</th>
                <th className="t-right">Toplam</th>
              </tr>
            </thead>
            <tbody>
              {jobs.map((j) => {
                const missed = (j.counts.bounced || 0) + j.counts.failed;
                return (
                <tr
                  key={j.id}
                  tabIndex={0}
                  onClick={() => go('gonderim', j.id)}
                  onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), go('gonderim', j.id))}
                >
                  <td className="num nowrap">{fmtDate(j.createdAt)}</td>
                  <td className="cell-subject">
                    <a href={`#/gonderim/${j.id}`} onClick={(e) => e.stopPropagation()}>
                      {j.subject}
                    </a>
                  </td>
                  <td>
                    <span className={`job-status job-status--${j.status}`}>{STATUS_TEXT[j.status]}</span>
                  </td>
                  <td className="num t-right">{fmtNum(j.counts.sent)}</td>
                  <td className={`num t-right${missed ? ' is-failed' : ''}`}>{fmtNum(missed)}</td>
                  <td className="num t-right">{fmtNum(j.counts.total)}</td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
