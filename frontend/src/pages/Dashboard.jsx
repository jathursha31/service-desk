import { Link } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { fmtDateTime, label, useLoad } from '../lib/hooks.js';
import { ErrorBanner, Loading, PriorityBadge, StatusBadge } from '../components/ui.jsx';

const STATUSES = ['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'RESOLVED', 'CANCELLED'];
const PRIORITIES = ['URGENT', 'HIGH', 'MEDIUM', 'LOW'];

export default function Dashboard() {
  const { user, isManager } = useAuth();
  const { data, error, loading } = useLoad(() => api('/dashboard'), []);
  if (loading) return <Loading />;
  if (error) return <ErrorBanner error={error} />;

  const maxPrio = Math.max(1, ...PRIORITIES.map((p) => data.byPriority[p]));

  return (
    <>
      <header className="page-head">
        <div>
          <h1>Dashboard</h1>
          <p className="muted">
            {isManager ? 'All service requests across the team.' : `Requests assigned to or created by you, ${user.name.split(' ')[0]}.`}
          </p>
        </div>
        <Link className="btn btn-primary" to="/requests/new">
          New request
        </Link>
      </header>

      <section className="kpis">
        <Kpi label="Total requests" value={data.totals.requests} to="/requests" />
        <Kpi label="Active" value={data.totals.active} to="/requests?status=OPEN,ASSIGNED,IN_PROGRESS" />
        <Kpi label="Unassigned" value={data.totals.unassigned} to="/requests?status=OPEN" tone={data.totals.unassigned ? 'warn' : ''} />
        <Kpi label="Past preferred date" value={data.totals.overdue} tone={data.totals.overdue ? 'danger' : ''} hint="Active requests whose appointment date has passed" />
        {isManager && <Kpi label="Customers" value={data.totals.customers} to="/customers" />}
      </section>

      <section className="grid-2">
        <div className="card">
          <h2>By status</h2>
          <div className="status-tiles">
            {STATUSES.map((s) => (
              <Link key={s} to={`/requests?status=${s}`} className={`status-tile tile-${s}`}>
                <span className="tile-count">{data.byStatus[s]}</span>
                <span>{label(s)}</span>
              </Link>
            ))}
          </div>
        </div>
        <div className="card">
          <h2>By priority</h2>
          <div className="bars">
            {PRIORITIES.map((p) => (
              <Link key={p} to={`/requests?priority=${p}`} className="bar-row">
                <span className="bar-label">
                  <PriorityBadge priority={p} />
                </span>
                <span className="bar-track">
                  <span className={`bar-fill prio-fill-${p}`} style={{ width: `${(data.byPriority[p] / maxPrio) * 100}%` }} />
                </span>
                <span className="bar-value">
                  {data.byPriority[p]} <span className="muted small">({data.activeByPriority[p]} active)</span>
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="card">
        <h2>Status × priority</h2>
        <div className="table-wrap">
          <table className="table matrix">
            <thead>
              <tr>
                <th>Status</th>
                {PRIORITIES.map((p) => (
                  <th key={p} className="num">{label(p)}</th>
                ))}
                <th className="num">Total</th>
              </tr>
            </thead>
            <tbody>
              {STATUSES.map((s) => (
                <tr key={s}>
                  <td><StatusBadge status={s} /></td>
                  {PRIORITIES.map((p) => (
                    <td key={p} className="num">
                      {data.matrix[s][p] ? <Link to={`/requests?status=${s}&priority=${p}`}>{data.matrix[s][p]}</Link> : <span className="muted">0</span>}
                    </td>
                  ))}
                  <td className="num strong">{data.byStatus[s]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className={isManager ? 'grid-2' : ''}>
        {isManager && (
          <div className="card">
            <h2>Staff workload</h2>
            <table className="table">
              <thead>
                <tr><th>Staff</th><th className="num">Assigned</th><th className="num">In progress</th><th className="num">Resolved</th></tr>
              </thead>
              <tbody>
                {data.workload.map((w) => (
                  <tr key={w.id}>
                    <td><Link to={`/requests?assignedTo=${w.id}`}>{w.name}</Link></td>
                    <td className="num">{w.assigned}</td>
                    <td className="num">{w.inProgress}</td>
                    <td className="num">{w.resolved}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="card">
          <div className="card-head">
            <h2>Recent activity</h2>
            <Link to="/activity">View all</Link>
          </div>
          <ActivityList items={data.recentActivity} compact />
        </div>
      </section>
    </>
  );
}

function Kpi({ label: text, value, to, tone = '', hint }) {
  const body = (
    <>
      <span className="kpi-value">{value}</span>
      <span className="kpi-label">{text}</span>
    </>
  );
  return to ? (
    <Link to={to} className={`kpi ${tone}`} title={hint}>{body}</Link>
  ) : (
    <div className={`kpi ${tone}`} title={hint}>{body}</div>
  );
}

export function ActivityList({ items, compact }) {
  if (!items.length) return <p className="muted">No activity yet.</p>;
  return (
    <ul className={`timeline ${compact ? 'compact' : ''}`}>
      {items.map((a) => (
        <li key={a.id}>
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
            {a.toStatus && a.fromStatus && (
              <span className="transition">
                <StatusBadge status={a.fromStatus} /> → <StatusBadge status={a.toStatus} />
              </span>
            )}
          </div>
          <div className="tl-msg">{a.message}</div>
          <div className="tl-time muted small">{fmtDateTime(a.createdAt)} · {a.actor.role === 'MANAGER' ? 'Manager' : 'Staff'}</div>
        </li>
      ))}
    </ul>
  );
}
