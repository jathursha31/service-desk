import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { fmtDate, label, todayIso, useLoad } from '../lib/hooks.js';
import { Empty, ErrorBanner, Pagination, PriorityBadge, StatusBadge } from '../components/ui.jsx';

const STATUSES = ['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'RESOLVED', 'CANCELLED'];
const PRIORITIES = ['URGENT', 'HIGH', 'MEDIUM', 'LOW'];

export default function Requests() {
  const { isManager } = useAuth();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const q = {
    search: params.get('search') || '',
    status: params.get('status') || '',
    priority: params.get('priority') || '',
    assignedTo: params.get('assignedTo') || '',
    sort: params.get('sort') || '-createdAt',
    page: Number(params.get('page') || 1),
  };
  const [term, setTerm] = useState(q.search);

  const update = (patch) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) (v ? next.set(k, v) : next.delete(k));
    if (!('page' in patch)) next.delete('page');
    setParams(next, { replace: true });
  };
  useEffect(() => {
    const t = setTimeout(() => term !== q.search && update({ search: term }), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [term]);

  const staff = useLoad(() => (isManager ? api('/users', { query: { role: 'STAFF' } }) : Promise.resolve({ data: [] })), [isManager]);
  const { data, error, loading } = useLoad(
    () => api('/requests', { query: { ...q, pageSize: 10 } }),
    [q.search, q.status, q.priority, q.assignedTo, q.sort, q.page]
  );
  const today = todayIso();
  const statusSet = new Set(q.status.split(',').filter(Boolean));
  const toggleStatus = (s) => {
    statusSet.has(s) ? statusSet.delete(s) : statusSet.add(s);
    update({ status: [...statusSet].join(',') });
  };

  return (
    <>
      <header className="page-head">
        <div>
          <h1>Service requests</h1>
          <p className="muted">{isManager ? 'All requests.' : 'Requests assigned to or created by you.'}</p>
        </div>
        <Link className="btn btn-primary" to="/requests/new">New request</Link>
      </header>

      <div className="card">
        <div className="chips" role="group" aria-label="Filter by status">
          {STATUSES.map((s) => (
            <button key={s} className={`chip ${statusSet.has(s) ? 'on' : ''}`} onClick={() => toggleStatus(s)} aria-pressed={statusSet.has(s)}>
              {label(s)}
            </button>
          ))}
        </div>
        <div className="filters">
          <input type="search" placeholder="Search ref, title, customer…" value={term} onChange={(e) => setTerm(e.target.value)} aria-label="Search requests" />
          <select value={q.priority} onChange={(e) => update({ priority: e.target.value })} aria-label="Priority">
            <option value="">Any priority</option>
            {PRIORITIES.map((p) => <option key={p} value={p}>{label(p)}</option>)}
          </select>
          <select value={q.assignedTo} onChange={(e) => update({ assignedTo: e.target.value })} aria-label="Assignee">
            <option value="">Anyone</option>
            <option value="me">Assigned to me</option>
            {isManager && <option value="unassigned">Unassigned</option>}
            {(staff.data?.data || []).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
          <select value={q.sort} onChange={(e) => update({ sort: e.target.value })} aria-label="Sort">
            <option value="-createdAt">Newest first</option>
            <option value="createdAt">Oldest first</option>
            <option value="-priority">Highest priority</option>
            <option value="preferredDate">Soonest appointment</option>
          </select>
          {(q.search || q.status || q.priority || q.assignedTo) && (
            <button className="btn btn-ghost" onClick={() => { setTerm(''); setParams({}, { replace: true }); }}>Clear</button>
          )}
        </div>

        <ErrorBanner error={error} />
        {data && (data.data.length === 0 ? (
          <Empty>No requests match these filters.</Empty>
        ) : (
          <div className="table-wrap">
            <table className={`table clickable ${loading ? 'is-loading' : ''}`}>
              <thead>
                <tr><th>Ref</th><th>Title</th><th>Customer</th><th>Status</th><th>Priority</th><th>Assignee</th><th>Preferred date</th></tr>
              </thead>
              <tbody>
                {data.data.map((r) => {
                  const late = r.preferredDate < today && !['RESOLVED', 'CANCELLED'].includes(r.status);
                  return (
                    <tr key={r.id} onClick={() => navigate(`/requests/${r.id}`)}>
                      <td className="nowrap"><Link to={`/requests/${r.id}`} onClick={(e) => e.stopPropagation()}>{r.reference}</Link></td>
                      <td>{r.title}<div className="muted small">{r.category.name}</div></td>
                      <td>{r.customer.name}<div className="muted small">{r.address.city}</div></td>
                      <td><StatusBadge status={r.status} /></td>
                      <td><PriorityBadge priority={r.priority} /></td>
                      <td>{r.assignee?.name || <span className="muted">Unassigned</span>}</td>
                      <td className={`nowrap ${late ? 'late' : ''}`} title={late ? 'Preferred date has passed' : ''}>{fmtDate(r.preferredDate)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ))}
        {data && <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={(p) => update({ page: String(p) })} />}
      </div>
    </>
  );
}
