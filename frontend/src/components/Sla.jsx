import { useEffect, useState } from 'react';
import { fmtDateTime } from '../lib/hooks.js';
import Icon from './Icon.jsx';

const HOUR = 3600 * 1000;

/** Re-renders every `ms` so countdowns stay live. */
function useNow(ms = 30000) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

export function fmtDuration(hours) {
  const mins = Math.max(1, Math.round(Math.abs(hours) * 60));
  if (mins < 60) return `${mins}m`;
  if (mins < 48 * 60) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return m ? `${h}h ${m}m` : `${h}h`;
  }
  const totalH = Math.round(mins / 60);
  const d = Math.floor(totalH / 24);
  const h = totalH % 24;
  return h ? `${d}d ${h}h` : `${d}d`;
}

/** Live state for an open request (the server's snapshot ages while the page is open). */
function liveSla(sla, now) {
  if (!sla || ['MET', 'MISSED'].includes(sla.state)) return sla;
  const remaining = (Date.parse(sla.dueAt) - now) / HOUR;
  const state = remaining < 0 ? 'BREACHED' : remaining <= sla.targetHours * 0.25 ? 'AT_RISK' : 'ON_TRACK';
  return { ...sla, state, remainingHours: remaining, elapsedHours: sla.targetHours - remaining };
}

const ICON = { ON_TRACK: 'clock', AT_RISK: 'alert', BREACHED: 'alert', MET: 'check', MISSED: 'x' };

function text(s) {
  switch (s.state) {
    case 'ON_TRACK':
    case 'AT_RISK':
      return `${fmtDuration(s.remainingHours)} left`;
    case 'BREACHED':
      return `${fmtDuration(s.remainingHours)} over`;
    case 'MET':
      return `Met · ${fmtDuration(s.elapsedHours)}`;
    case 'MISSED':
      return `Missed · ${fmtDuration(s.elapsedHours)}`;
    default:
      return '';
  }
}

/** Compact SLA chip: "5h 20m left", "3h over", "Met · 16h". */
export function SlaBadge({ sla, hideOnTrack = false }) {
  const now = useNow();
  const s = liveSla(sla, now);
  if (!s || (hideOnTrack && s.state === 'ON_TRACK')) return null;
  return (
    <span className={`badge sla sla-${s.state}`} title={`Resolution target ${s.targetHours}h · due ${fmtDateTime(s.dueAt)}`}>
      <Icon name={ICON[s.state]} size={12} strokeWidth={2.6} />
      {text(s)}
    </span>
  );
}

/** Detail-page panel: progress through the SLA window. */
export function SlaMeter({ sla }) {
  const now = useNow(15000);
  const s = liveSla(sla, now);
  if (!s) return <p className="muted small">No service-level target applies to cancelled requests.</p>;
  const share = Math.min(1, Math.max(0, s.elapsedHours / s.targetHours));
  return (
    <div className={`sla-meter sla-${s.state}`}>
      <div className="sla-meter-top">
        <span><strong>{s.targetHours}h</strong> resolution target</span>
        <SlaBadge sla={sla} />
      </div>
      <div className="sla-track"><span style={{ width: `${share * 100}%` }} /></div>
      <div className="muted small">
        {['MET', 'MISSED'].includes(s.state) ? `Resolved ${fmtDuration(s.elapsedHours)} after it was logged` : `Due ${fmtDateTime(s.dueAt)}`}
      </div>
    </div>
  );
}

/** Read-only or interactive 1–5 stars. */
export function Stars({ value = 0, onChange, size = 18 }) {
  const [hover, setHover] = useState(0);
  const shown = hover || value;
  const words = ['', 'Very poor', 'Poor', 'Okay', 'Good', 'Excellent'];
  return (
    <span className={`stars ${onChange ? 'interactive' : ''}`} onMouseLeave={() => setHover(0)} role={onChange ? 'radiogroup' : 'img'}
      aria-label={onChange ? 'Rating' : `${value} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) =>
        onChange ? (
          <button key={n} type="button" className={n <= shown ? 'on' : ''} onMouseEnter={() => setHover(n)} onClick={() => onChange(n)}
            role="radio" aria-checked={value === n} aria-label={`${n} – ${words[n]}`}>
            <Icon name="star" size={size} />
          </button>
        ) : (
          <i key={n} className={n <= shown ? 'on' : ''}><Icon name="star" size={size} /></i>
        )
      )}
      {onChange && <span className="stars-word">{words[shown]}</span>}
    </span>
  );
}
