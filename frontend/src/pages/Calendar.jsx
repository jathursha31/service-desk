import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { label, todayIso, useLoad } from '../lib/hooks.js';
import { Avatar, Empty, ErrorBanner, PriorityBadge, StatusBadge } from '../components/ui.jsx';
import Icon from '../components/Icon.jsx';
import { STATUS_COLOR } from './Dashboard.jsx';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const pad = (n) => String(n).padStart(2, '0');
const iso = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`;

/** Monday-first 6-week grid for the month containing (year, month). */
function monthGrid(year, month) {
  const first = new Date(Date.UTC(year, month, 1));
  const offset = (first.getUTCDay() + 6) % 7;
  return Array.from({ length: 42 }, (_, i) => {
    const d = new Date(Date.UTC(year, month, 1 - offset + i));
    return { iso: d.toISOString().slice(0, 10), day: d.getUTCDate(), inMonth: d.getUTCMonth() === month };
  });
}

export default function Calendar() {
  const { isManager } = useAuth();
  const today = todayIso();
  const [cursor, setCursor] = useState(() => ({ y: Number(today.slice(0, 4)), m: Number(today.slice(5, 7)) - 1 }));
  const [selected, setSelected] = useState(today);
  const [hideClosed, setHideClosed] = useState(false);

  const grid = useMemo(() => monthGrid(cursor.y, cursor.m), [cursor]);
  const from = grid[0].iso;
  const to = grid[grid.length - 1].iso;
  const { data, error, loading } = useLoad(
    () => api('/requests', { query: { dateFrom: from, dateTo: to, pageSize: 100, sort: 'preferredDate' } }),
    [from, to]
  );

  const byDay = useMemo(() => {
    const map = {};
    for (const r of data?.data || []) {
      if (hideClosed && ['RESOLVED', 'CANCELLED'].includes(r.status)) continue;
      (map[r.preferredDate] ||= []).push(r);
    }
    return map;
  }, [data, hideClosed]);

  const move = (delta) =>
    setCursor(({ y, m }) => {
      const d = new Date(Date.UTC(y, m + delta, 1));
      return { y: d.getUTCFullYear(), m: d.getUTCMonth() };
    });
  const goToday = () => {
    setCursor({ y: Number(today.slice(0, 4)), m: Number(today.slice(5, 7)) - 1 });
    setSelected(today);
  };

  const monthName = new Date(Date.UTC(cursor.y, cursor.m, 1)).toLocaleDateString(undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const dayList = byDay[selected] || [];
  const inMonthTotal = grid.filter((c) => c.inMonth).reduce((n, c) => n + (byDay[c.iso]?.length || 0), 0);

  return (
    <>
      <header className="page-head">
        <div>
          <div className="eyebrow"><Icon name="calendar" size={14} /> Schedule</div>
          <h1>Appointment calendar</h1>
          <p className="muted">
            {isManager ? 'Preferred appointment dates across the team.' : 'Appointments for your requests.'} {inMonthTotal} this month.
          </p>
        </div>
        <div className="row">
          <label className="switch">
            <input type="checkbox" checked={hideClosed} onChange={(e) => setHideClosed(e.target.checked)} />
            <span /> Hide resolved &amp; cancelled
          </label>
        </div>
      </header>

      <div className="cal-layout">
        <div className="card cal-card">
          <div className="cal-toolbar">
            <h2 className="cal-month" key={monthName}>{monthName}</h2>
            <div className="row">
              <button className="btn" onClick={goToday}>Today</button>
              <button className="btn btn-icon" onClick={() => move(-1)} aria-label="Previous month"><Icon name="chevronLeft" size={16} /></button>
              <button className="btn btn-icon" onClick={() => move(1)} aria-label="Next month"><Icon name="chevronRight" size={16} /></button>
            </div>
          </div>
          <ErrorBanner error={error} />
          <div className={`cal-grid ${loading ? 'is-loading' : ''}`} key={`${cursor.y}-${cursor.m}`}>
            {WEEKDAYS.map((d) => <div key={d} className="cal-wd">{d}</div>)}
            {grid.map((c, i) => {
              const items = byDay[c.iso] || [];
              const open = items.filter((r) => !['RESOLVED', 'CANCELLED'].includes(r.status));
              const overdue = c.iso < today && open.length > 0;
              return (
                <button
                  key={c.iso}
                  className={`cal-day ${c.inMonth ? '' : 'out'} ${c.iso === today ? 'today' : ''} ${c.iso === selected ? 'sel' : ''} ${overdue ? 'overdue' : ''}`}
                  style={{ animationDelay: `${(i % 7) * 18 + Math.floor(i / 7) * 30}ms` }}
                  onClick={() => setSelected(c.iso)}
                  aria-label={`${c.iso}: ${items.length} appointments`}
                >
                  <span className="cal-num">{c.day}</span>
                  <span className="cal-items">
                    {items.slice(0, 3).map((r) => (
                      <span key={r.id} className="cal-pill" style={{ '--c': STATUS_COLOR[r.status] }}>
                        <i />{r.title}
                      </span>
                    ))}
                    {items.length > 3 && <span className="cal-more">+{items.length - 3} more</span>}
                  </span>
                  {items.length > 0 && (
                    <span className="cal-dots">{items.slice(0, 5).map((r) => <i key={r.id} style={{ background: STATUS_COLOR[r.status] }} />)}</span>
                  )}
                </button>
              );
            })}
          </div>
          <div className="cal-legend">
            {Object.entries(STATUS_COLOR).map(([s, c]) => <span key={s}><i style={{ background: c }} />{label(s)}</span>)}
          </div>
        </div>

        <aside className="card cal-side" key={selected}>
          <div className="cal-side-date">
            <span>{new Date(`${selected}T00:00:00Z`).toLocaleDateString(undefined, { weekday: 'long', timeZone: 'UTC' })}</span>
            <strong>{new Date(`${selected}T00:00:00Z`).toLocaleDateString(undefined, { day: 'numeric', month: 'long', timeZone: 'UTC' })}</strong>
          </div>
          {dayList.length === 0 ? (
            <Empty icon="calendar">No appointments on this day.</Empty>
          ) : (
            <ul className="cal-list">
              {dayList.map((r, i) => (
                <li key={r.id} style={{ animationDelay: `${i * 50}ms` }}>
                  <Link to={`/requests/${r.id}`} className="cal-entry" style={{ '--c': STATUS_COLOR[r.status] }}>
                    <div className="row" style={{ justifyContent: 'space-between' }}>
                      <span className="ref">{r.reference}</span>
                      <StatusBadge status={r.status} />
                    </div>
                    <strong>{r.title}</strong>
                    <span className="muted small"><Icon name="mapPin" size={12} /> {r.customer.name} · {r.address.city}</span>
                    <div className="row" style={{ justifyContent: 'space-between' }}>
                      <PriorityBadge priority={r.priority} />
                      {r.assignee ? (
                        <span className="person small"><Avatar name={r.assignee.name} size={22} />{r.assignee.name}</span>
                      ) : (
                        <span className="muted small">Unassigned</span>
                      )}
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </aside>
      </div>
    </>
  );
}
