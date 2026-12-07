import { useEffect, useRef, useState } from 'react';
import { label } from '../lib/hooks.js';
import Icon from './Icon.jsx';

export const StatusBadge = ({ status }) => (
  <span className={`badge status-${status}`}>
    <span className="dot" />
    {label(status)}
  </span>
);

const PRIO_BARS = { LOW: 1, MEDIUM: 2, HIGH: 3, URGENT: 4 };
export const PriorityBadge = ({ priority }) => (
  <span className={`badge prio prio-${priority}`}>
    <span className="prio-bars" aria-hidden="true">
      {[1, 2, 3, 4].map((i) => <i key={i} className={i <= PRIO_BARS[priority] ? 'on' : ''} />)}
    </span>
    {label(priority)}
  </span>
);

export function ErrorBanner({ error }) {
  if (!error) return null;
  const msg = typeof error === 'string' ? error : error.message;
  return (
    <div className="alert" role="alert">
      <Icon name="alert" size={18} />
      <span>
        {error.status ? <strong>{error.status} · </strong> : null}
        {msg}
      </span>
    </div>
  );
}

export function Field({ label: text, error, children, hint, required }) {
  return (
    <label className={`field ${error ? 'has-error' : ''}`}>
      <span className="field-label">
        {text}
        {required && <span className="req"> *</span>}
      </span>
      {children}
      {error ? <span className="field-error">{error}</span> : hint ? <span className="field-hint">{hint}</span> : null}
    </label>
  );
}

export function Pagination({ page, pageSize, total, onPage }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return (
    <div className="pagination">
      <span className="muted small">
        {total === 0 ? 'No results' : <>Showing <strong>{(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)}</strong> of <strong>{total}</strong></>}
      </span>
      <div className="row">
        <button className="btn btn-icon-only" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Previous page">
          <Icon name="chevronLeft" />
        </button>
        <span className="page-pill">{page} / {pages}</span>
        <button className="btn btn-icon-only" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label="Next page">
          <Icon name="chevronRight" />
        </button>
      </div>
    </div>
  );
}

export function Modal({ title, icon, onClose, children }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    document.body.classList.add('no-scroll');
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.classList.remove('no-scroll');
    };
  }, [onClose]);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head">
          <div className="row">
            {icon && <span className="modal-icon"><Icon name={icon} /></span>}
            <h3>{title}</h3>
          </div>
          <button className="btn-close" onClick={onClose} aria-label="Close">
            <Icon name="x" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

/** Shimmering placeholder blocks shown while data loads. */
export function Skeleton({ rows = 5, kpis = false }) {
  return (
    <div className="skeleton-page" aria-busy="true" aria-label="Loading">
      <div className="sk sk-title" />
      <div className="sk sk-sub" />
      {kpis && (
        <div className="kpis">
          {[0, 1, 2, 3].map((i) => <div key={i} className="sk sk-kpi" />)}
        </div>
      )}
      <div className="card">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="sk sk-row" style={{ width: `${92 - (i % 3) * 12}%` }} />
        ))}
      </div>
    </div>
  );
}
export const Loading = () => <Skeleton />;

export function Empty({ children, icon = 'inbox' }) {
  return (
    <div className="empty">
      <span className="empty-icon"><Icon name={icon} size={26} /></span>
      <div>{children}</div>
    </div>
  );
}

const AVATAR_HUES = [155, 38, 200, 310, 172, 14, 75, 28]; // emerald, brass, petrol, plum, teal, brick, olive, amber
/** Initials in a colour chosen from the name, so each person keeps the same colour. */
export function Avatar({ name = '?', size = 32 }) {
  const initials = name.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase();
  const hue = AVATAR_HUES[[...name].reduce((a, c) => a + c.charCodeAt(0), 0) % AVATAR_HUES.length];
  return (
    <span className="avatar" style={{ '--h': hue, width: size, height: size, fontSize: size * 0.38 }} title={name}>
      {initials}
    </span>
  );
}

const reduceMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Counts up from 0 to value with an ease-out curve. */
export function CountUp({ value, duration = 900 }) {
  const [shown, setShown] = useState(reduceMotion() ? value : 0);
  const from = useRef(0);
  useEffect(() => {
    if (reduceMotion()) return setShown(value);
    const start = performance.now();
    const begin = from.current;
    let raf;
    const tick = (now) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setShown(Math.round(begin + (value - begin) * eased));
      if (t < 1) raf = requestAnimationFrame(tick);
      else from.current = value;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, duration]);
  return <>{shown}</>;
}

/** Adds a ripple at the click point; use on buttons via onPointerDown. */
export function ripple(e) {
  const el = e.currentTarget;
  if (reduceMotion() || el.disabled) return;
  const r = el.getBoundingClientRect();
  const s = document.createElement('span');
  const d = Math.max(r.width, r.height) * 2;
  s.className = 'ripple';
  s.style.cssText = `width:${d}px;height:${d}px;left:${e.clientX - r.left - d / 2}px;top:${e.clientY - r.top - d / 2}px`;
  el.appendChild(s);
  setTimeout(() => s.remove(), 600);
}
