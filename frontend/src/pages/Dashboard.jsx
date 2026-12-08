import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { fmtDateTime, label, useLoad } from '../lib/hooks.js';
import { Avatar, CountUp, ErrorBanner, Skeleton, StatusBadge } from '../components/ui.jsx';
import Icon from '../components/Icon.jsx';

const STATUSES = ['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'RESOLVED', 'CANCELLED'];
const PRIORITIES = ['URGENT', 'HIGH', 'MEDIUM', 'LOW'];
export const STATUS_COLOR = { OPEN: '#2f7ea1', ASSIGNED: '#8a5a83', IN_PROGRESS: '#c98a1b', RESOLVED: '#1f8a5b', CANCELLED: '#9a948a' };
const PRIO_COLOR = { URGENT: '#c0412b', HIGH: '#c98a1b', MEDIUM: '#2f7ea1', LOW: '#a8a29e' };

/** True one frame after mount, so CSS transitions animate from their start values. */
function useMounted() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const r = requestAnimationFrame(() => setOn(true));
    return () => cancelAnimationFrame(r);
  }, []);
  return on;
}

export default function Dashboard() {
  const { user, isManager } = useAuth();
  const { data, error, loading } = useLoad(() => api('/dashboard'), []);
  if (loading) return <Skeleton kpis rows={6} />;
  if (error) return <ErrorBanner error={error} />;

  const t = data.totals;
  const resolvedPct = t.requests ? Math.round((data.byStatus.RESOLVED / t.requests) * 100) : 0;

  return (
    <>
      <section className="hero">
        <div className="hero-orb" />
        <div className="hero-inner">
          <div>
            <div className="eyebrow" style={{ color: '#e9d29a' }}><Icon name="sparkles" size={14} /> {isManager ? 'Team overview' : 'Your workspace'}</div>
            <h1>{isManager ? 'Here’s how the team is doing' : `Ready when you are, ${user.name.split(' ')[0]}`}</h1>
            <p>{isManager ? 'Live counts across every service request, customer and technician.' : 'Requests assigned to you or logged by you, at a glance.'}</p>
          </div>
          <div className="hero-stats">
            <div className="hero-stat"><strong><CountUp value={t.active} /></strong><span>Active now</span></div>
            <div className="hero-stat"><strong><CountUp value={resolvedPct} />%</strong><span>Resolved rate</span></div>
            <Link to="/requests/new" className="btn"><Icon name="plus" size={16} strokeWidth={2.5} /> New request</Link>
          </div>
        </div>
      </section>

      <section className="kpis stagger">
        <Kpi label="Total requests" value={t.requests} icon="requests" color="#14553f" to="/requests" />
        <Kpi label="Active" value={t.active} icon="zap" color="#2f7ea1" to="/requests?status=OPEN,ASSIGNED,IN_PROGRESS" />
        <Kpi label="Waiting for assignment" value={t.unassigned} icon="inbox" color="#b8893a" to="/requests?status=OPEN" />
        <Kpi label="Past SLA target" value={t.slaBreached} icon="target" color="#8a5a83" to="/analytics" />
        <Kpi label="Past preferred date" value={t.overdue} icon="clock" color="#c0412b" to="/requests?status=OPEN,ASSIGNED,IN_PROGRESS&sort=preferredDate" />
        {isManager && <Kpi label="Customers" value={t.customers} icon="customers" color="#1f8a5b" to="/customers" />}
      </section>

      <section className="grid-2">
        <div className="card">
          <div className="card-head"><h2>Requests by status</h2><span className="muted small">click a slice to filter</span></div>
          <Donut byStatus={data.byStatus} total={t.requests} />
        </div>
        <div className="card">
          <div className="card-head"><h2>Requests by priority</h2><span className="muted small">bright = still active</span></div>
          <PriorityBars byPriority={data.byPriority} active={data.activeByPriority} />
        </div>
      </section>

      <section className="card">
        <div className="card-head"><h2>Status × priority heatmap</h2><span className="muted small">darker = more requests</span></div>
        <Heatmap matrix={data.matrix} byStatus={data.byStatus} />
      </section>

      <section className={isManager ? 'grid-3-1' : ''}>
        <div className="card">
          <div className="card-head">
            <h2>Recent activity</h2>
            <Link to="/activity" className="row small">View all <Icon name="arrowRight" size={14} /></Link>
          </div>
          <ActivityList items={data.recentActivity} compact />
        </div>
        {isManager && (
          <div className="card">
            <div className="card-head"><h2>Team workload</h2></div>
            <Workload rows={data.workload} />
          </div>
        )}
      </section>
    </>
  );
}

function Kpi({ label: text, value, to, icon, color }) {
  return (
    <Link to={to} className="kpi" style={{ '--kpi-color': color }}>
      <div className="kpi-top">
        <span className="kpi-icon"><Icon name={icon} size={18} /></span>
        <Icon name="arrowRight" size={16} className="kpi-go" />
      </div>
      <span className="kpi-value"><CountUp value={value} /></span>
      <span className="kpi-label">{text}</span>
    </Link>
  );
}

function Donut({ byStatus, total }) {
  const on = useMounted();
  const [hot, setHot] = useState(null);
  const r = 78;
  const c = 2 * Math.PI * r;
  let offset = 0;
  const segs = STATUSES.map((s) => {
    const len = total ? (byStatus[s] / total) * c : 0;
    const seg = { s, len, offset };
    offset += len;
    return seg;
  });
  const shown = hot ? byStatus[hot] : total;
  return (
    <div className="donut-wrap">
      <div className={`donut ${hot ? 'has-hot' : ''}`}>
        <svg viewBox="0 0 190 190" width="190" height="190">
          <circle className="track" cx="95" cy="95" r={r} />
          {segs.map(({ s, len, offset: o }) => (
            <Link key={s} to={`/requests?status=${s}`}>
              <circle
                className={`seg ${hot === s ? 'hot' : ''}`}
                cx="95" cy="95" r={r}
                stroke={STATUS_COLOR[s]}
                strokeDasharray={`${on ? Math.max(0, len - 2) : 0} ${c}`}
                strokeDashoffset={on ? -o : 0}
                onMouseEnter={() => setHot(s)}
                onMouseLeave={() => setHot(null)}
              >
                <title>{`${label(s)}: ${byStatus[s]}`}</title>
              </circle>
            </Link>
          ))}
        </svg>
        <div className="donut-center">
          <strong><CountUp value={shown} duration={500} /></strong>
          <span>{hot ? label(hot) : 'Total requests'}</span>
        </div>
      </div>
      <ul className="legend">
        {STATUSES.map((s) => (
          <li key={s}>
            <Link to={`/requests?status=${s}`} className={hot === s ? 'hot' : ''} onMouseEnter={() => setHot(s)} onMouseLeave={() => setHot(null)}>
              <span className="sw" style={{ background: STATUS_COLOR[s] }} />
              {label(s)}
              <span className="val">{byStatus[s]}</span>
              <span className="pct">{total ? Math.round((byStatus[s] / total) * 100) : 0}%</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

function PriorityBars({ byPriority, active }) {
  const on = useMounted();
  const max = Math.max(1, ...PRIORITIES.map((p) => byPriority[p]));
  return (
    <div className="bars">
      {PRIORITIES.map((p) => (
        <Link key={p} to={`/requests?priority=${p}`} className="bar-row" title={`${active[p]} active of ${byPriority[p]}`}>
          <span className="row" style={{ gap: 8, fontWeight: 600 }}>
            <span className="sw" style={{ width: 8, height: 8, borderRadius: 3, background: PRIO_COLOR[p] }} />{label(p)}
          </span>
          <span className="bar-track">
            <span className={`bar-fill prio-fill-${p}`} style={{ width: on ? `${(byPriority[p] / max) * 100}%` : 0 }}>
              <span className="bar-active" style={{ width: byPriority[p] ? `${(active[p] / byPriority[p]) * 100}%` : 0 }} />
            </span>
          </span>
          <span className="bar-value">{byPriority[p]}<span className="muted small"> · {active[p]}</span></span>
        </Link>
      ))}
    </div>
  );
}

function Heatmap({ matrix, byStatus }) {
  const max = Math.max(1, ...STATUSES.flatMap((s) => PRIORITIES.map((p) => matrix[s][p])));
  return (
    <div className="table-wrap">
      <table className="table matrix">
        <thead>
          <tr>
            <th>Status</th>
            {PRIORITIES.map((p) => <th key={p} style={{ textAlign: 'center' }}>{label(p)}</th>)}
            <th className="num">Total</th>
          </tr>
        </thead>
        <tbody>
          {STATUSES.map((s) => (
            <tr key={s}>
              <td><StatusBadge status={s} /></td>
              {PRIORITIES.map((p) => {
                const n = matrix[s][p];
                return (
                  <td key={p} className="heat">
                    <Link
                      to={`/requests?status=${s}&priority=${p}`}
                      className={`heat-cell ${n ? '' : 'zero'}`}
                      style={n ? { background: `color-mix(in srgb, ${STATUS_COLOR[s]} ${12 + (n / max) * 60}%, transparent)` } : undefined}
                    >
                      {n}
                    </Link>
                  </td>
                );
              })}
              <td className="num strong">{byStatus[s]}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Workload({ rows }) {
  const on = useMounted();
  const max = Math.max(1, ...rows.map((w) => w.assigned + w.inProgress + w.resolved));
  return (
    <div>
      {rows.map((w) => {
        const total = w.assigned + w.inProgress + w.resolved;
        const pct = (n) => (on ? `${(n / max) * 100}%` : 0);
        return (
          <Link key={w.id} to={`/requests?assignedTo=${w.id}`} className="workload-row" style={{ color: 'inherit' }}>
            <span className="person"><Avatar name={w.name} size={30} /> <strong>{w.name}</strong></span>
            <span className="strong">{total}</span>
            <span className="stack">
              <i style={{ width: pct(w.assigned), background: STATUS_COLOR.ASSIGNED }} />
              <i style={{ width: pct(w.inProgress), background: STATUS_COLOR.IN_PROGRESS }} />
              <i style={{ width: pct(w.resolved), background: STATUS_COLOR.RESOLVED }} />
            </span>
            <span className="workload-meta" style={{ gridColumn: '1 / -1' }}>
              <span>Assigned <b>{w.assigned}</b></span><span>In progress <b>{w.inProgress}</b></span><span>Resolved <b>{w.resolved}</b></span>
            </span>
          </Link>
        );
      })}
    </div>
  );
}

const ACTION_STYLE = {
  REQUEST_CREATED: ['plus', '#2f7ea1'],
  REQUEST_ASSIGNED: ['userPlus', '#8a5a83'],
  REQUEST_REASSIGNED: ['userPlus', '#a0708f'],
  REQUEST_UPDATED: ['edit', '#857d6c'],
  NOTE_ADDED: ['message', '#3d8f9e'],
  FEEDBACK_RECORDED: ['star', '#b8893a'],
  CUSTOMER_CREATED: ['user', '#1f8a5b'],
  CUSTOMER_UPDATED: ['edit', '#857d6c'],
  CUSTOMER_DELETED: ['trash', '#c0412b'],
  ADDRESS_ADDED: ['mapPin', '#2a8a73'],
  ADDRESS_UPDATED: ['mapPin', '#857d6c'],
  ADDRESS_REMOVED: ['mapPin', '#c0412b'],
};
const statusStyle = (to) => ({ IN_PROGRESS: ['play', STATUS_COLOR.IN_PROGRESS], RESOLVED: ['check', STATUS_COLOR.RESOLVED], CANCELLED: ['ban', STATUS_COLOR.CANCELLED] })[to] || ['activity', '#b8893a'];

export function ActivityList({ items, compact }) {
  if (!items.length) return <p className="muted">No activity yet.</p>;
  return (
    <ul className={`timeline ${compact ? 'compact' : ''}`}>
      {items.map((a) => {
        const [icon, color] = a.action === 'STATUS_CHANGED' ? statusStyle(a.toStatus) : ACTION_STYLE[a.action] || ['activity', '#b8893a'];
        return (
          <li key={a.id}>
            <span className="tl-dot" style={{ '--c': color }}><Icon name={icon} size={16} strokeWidth={2.4} /></span>
            <div>
              <div className="tl-main">
                <strong>{a.actor.name}</strong>{' '}
                <span className="muted">{a.action.replaceAll('_', ' ').toLowerCase()}</span>{' '}
                {a.entityType === 'REQUEST' ? (
                  <Link to={`/requests/${a.entityId}`}>{a.entityLabel || `#${a.entityId}`}</Link>
                ) : a.entityLabel ? (
                  <Link to={`/customers/${a.entityId}`}>{a.entityLabel}</Link>
                ) : (
                  <span className="muted">(deleted customer)</span>
                )}
                {a.toStatus && a.fromStatus && !compact && (
                  <span className="transition"><StatusBadge status={a.fromStatus} /><Icon name="arrowRight" size={12} /><StatusBadge status={a.toStatus} /></span>
                )}
              </div>
              <div className="tl-msg">{a.message}</div>
              <div className="tl-time muted small"><Icon name="clock" size={12} /> {fmtDateTime(a.createdAt)} · {a.actor.role === 'MANAGER' ? 'Manager' : 'Staff'}</div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
