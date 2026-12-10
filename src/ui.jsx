import { useEffect, useId, useRef } from 'react';
import { CheckCircleIcon, WarningCircleIcon, InfoIcon, WarningIcon, ArrowBendUpLeftIcon } from '@phosphor-icons/react';
import { fmtTime } from './lib.js';

export function Button({ variant = 'secondary', size, icon: Icon, children, busy, className = '', ...props }) {
  return (
    <button
      type="button"
      className={`btn btn--${variant}${size ? ` btn--${size}` : ''}${busy ? ' is-busy' : ''} ${className}`}
      aria-busy={busy || undefined}
      {...props}
      disabled={props.disabled || busy}
    >
      {Icon && <Icon size={16} weight="bold" aria-hidden="true" />}
      {children && <span>{children}</span>}
    </button>
  );
}

export function Field({ label, hint, error, children, className = '' }) {
  const id = useId();
  const child = typeof children === 'function' ? children(id) : children;
  return (
    <div className={`field ${className}`}>
      <label className="field__label" htmlFor={id}>
        {label}
      </label>
      {child}
      {hint && !error && <p className="field__hint">{hint}</p>}
      {error && <p className="field__error">{error}</p>}
    </div>
  );
}

const NOTICE_ICONS = { ok: CheckCircleIcon, error: WarningCircleIcon, warn: WarningIcon, info: InfoIcon };

export function Notice({ tone = 'info', title, children, action }) {
  const Icon = NOTICE_ICONS[tone];
  return (
    <div className={`notice notice--${tone}`} role={tone === 'error' ? 'alert' : 'status'}>
      <Icon size={18} weight="fill" aria-hidden="true" className="notice__icon" />
      <div className="notice__body">
        {title && <p className="notice__title">{title}</p>}
        {children && <div className="notice__text">{children}</div>}
      </div>
      {action && <div className="notice__action">{action}</div>}
    </div>
  );
}

export function PageHeader({ title, children, actions }) {
  return (
    <header className="page-header">
      <div className="page-header__text">
        <h1>{title}</h1>
        {children && <p>{children}</p>}
      </div>
      {actions && <div className="page-header__actions">{actions}</div>}
    </header>
  );
}

export function Segmented({ value, onChange, options, label }) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          className="segmented__item"
          onClick={() => onChange(o.value)}
        >
          {o.icon && <o.icon size={15} weight="bold" aria-hidden="true" />}
          {o.label && <span>{o.label}</span>}
        </button>
      ))}
    </div>
  );
}

// Lastik damga: her alıcının sonucu. "Geri döndü" postadaki "göndericiye iade" damgası gibi okla basılır.
const STAMP_LABEL = { sent: 'Gönderildi', bounced: 'Geri döndü', failed: 'Hata', skipped: 'Atlandı' };

function tilt(seed) {
  let h = 0;
  for (const ch of String(seed)) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return ((Math.abs(h) % 9) - 6) / 2; // -3° ile +1° arası
}

export function Stamp({ status, at, seed, fresh, sending }) {
  if (sending) return <span className="queue-label is-sending">Gönderiliyor</span>;
  const label = STAMP_LABEL[status];
  if (!label) return <span className="queue-label">Sırada</span>;
  return (
    <span
      className={`stamp stamp--${status}${fresh ? ' is-fresh' : ''}`}
      style={{ '--tilt': `${tilt(seed)}deg` }}
    >
      {status === 'bounced' && <ArrowBendUpLeftIcon size={12} weight="bold" aria-hidden="true" />}
      <span>{label}</span>
      {status === 'sent' && at && <time dateTime={at}>{fmtTime(at)}</time>}
    </span>
  );
}

// Posta damgası + iptal dalgaları: gönderimin ilerlemesi
const POSTMARK_STATUS = {
  queued: 'Sırada',
  running: 'Gönderiliyor',
  paused: 'Duraklatıldı',
  done: 'Tamamlandı',
  cancelled: 'İptal edildi',
};

export function Postmark({ status, date, line }) {
  const d = date ? new Date(date) : new Date();
  return (
    <div className={`postmark postmark--${status}`} aria-hidden="true">
      <span className="postmark__status">{POSTMARK_STATUS[status] || status}</span>
      <span className="postmark__date">{d.toLocaleDateString('tr-TR', { day: '2-digit', month: '2-digit', year: '2-digit' })}</span>
      <span className="postmark__line">{line}</span>
    </div>
  );
}

export function Waves({ value, status, label }) {
  const pct = Math.max(0, Math.min(1, value || 0)) * 100;
  return (
    <div
      className={`waves waves--${status}`}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(pct)}
      style={{ '--p': `${pct}%` }}
    >
      <span className="waves__track" />
      <span className="waves__fill" />
    </div>
  );
}

export function ConfirmDialog({ open, title, children, confirmLabel, onConfirm, onClose, busy }) {
  const ref = useRef(null);
  const cancelRef = useRef(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      cancelRef.current?.focus();
    } else if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} className="dialog" onClose={onClose} onCancel={onClose} aria-labelledby="dialog-title">
      <h2 id="dialog-title">{title}</h2>
      <div className="dialog__body">{children}</div>
      <div className="dialog__actions">
        <Button ref={cancelRef} onClick={onClose} disabled={busy}>
          Vazgeç
        </Button>
        <Button variant="primary" onClick={onConfirm} busy={busy}>
          {confirmLabel}
        </Button>
      </div>
    </dialog>
  );
}

export function Pager({ page, pages, onPage }) {
  if (pages <= 1) return null;
  return (
    <nav className="pager" aria-label="Sayfalar">
      <Button size="sm" onClick={() => onPage(page - 1)} disabled={page <= 1}>
        Önceki
      </Button>
      <span className="pager__info">
        {page} / {pages}
      </span>
      <Button size="sm" onClick={() => onPage(page + 1)} disabled={page >= pages}>
        Sonraki
      </Button>
    </nav>
  );
}

export function SkeletonRows({ rows = 6, cols = 4 }) {
  return (
    <div className="skeleton" aria-label="Yükleniyor" role="status">
      {Array.from({ length: rows }, (_, r) => (
        <div className="skeleton__row" key={r}>
          {Array.from({ length: cols }, (_, c) => (
            <span key={c} className="skeleton__cell" style={{ width: `${40 + ((r * 7 + c * 13) % 45)}%` }} />
          ))}
        </div>
      ))}
    </div>
  );
}
