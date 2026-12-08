import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api, download } from '../lib/api.js';
import { useToast } from '../components/Toast.jsx';
import { useAuth } from '../lib/auth.jsx';
import { fmtDate, label, todayIso, useLoad } from '../lib/hooks.js';
import { Avatar, Empty, ErrorBanner, Pagination, PriorityBadge, Skeleton, StatusBadge } from '../components/ui.jsx';
import Icon from '../components/Icon.jsx';
import { SlaBadge } from '../components/Sla.jsx';
import { STATUS_COLOR } from './Dashboard.jsx';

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
  const toast = useToast();
  const [exporting, setExporting] = useState(false);
  const exportCsv = async () => {
    setExporting(true);
    try {
      const { page: _p, ...filters } = q;
      await download('/requests/export.csv', { query: filters });
      toast('CSV export downloaded');
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setExporting(false);
    }
  };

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

  if (!data && loading) return <Skeleton rows={8} />;

  return (
    <>
      <header className="page-head">
        <div>
          <div className="eyebrow"><Icon name="requests" size={14} /> Work queue</div>
          <h1>Service requests</h1>
          <p className="muted">{isManager ? 'Every request across the team.' : 'Requests assigned to you or logged by you.'}</p>
        </div>
        <div className="row">
          <button className="btn" onClick={exportCsv} disabled={exporting}>{exporting ? <span className="spinner dark" /> : <Icon name="download" size={15} />} Export CSV</button>
          <Link className="btn" to="/board"><Icon name="board" size={15} /> Board</Link>
          <Link className="btn btn-primary" to="/requests/new"><Icon name="plus" size={16} strokeWidth={2.5} /> New request</Link>
        </div>
      </header>

      <div className="card">
        <div className="chips" role="group" aria-label="Filter by status">
          <button className={`chip ${statusSet.size === 0 ? 'on' : ''}`} onClick={() => update({ status: '' })}>All</button>
          {STATUSES.map((s) => (
            <button key={s} className={`chip ${statusSet.has(s) ? 'on' : ''}`} onClick={() => toggleStatus(s)} aria-pressed={statusSet.has(s)}>
              <span className="dot" style={{ background: STATUS_COLOR[s] }} />{label(s)}
            </button>
          ))}
        </div>
        <div className="filters">
          <div className="search-box">
            <Icon name="search" size={16} />
            <input type="search" placeholder="Search reference, title, customer…" value={term} onChange={(e) => setTerm(e.target.value)} aria-label="Search requests" />
          </div>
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
            <button className="btn btn-ghost" onClick={() => { setTerm(''); setParams({}, { replace: true }); }}><Icon name="x" size={14} /> Clear</button>
          )}
        </div>

        <ErrorBanner error={error} />
        {data && (data.data.length === 0 ? (
          <Empty icon="inbox">No requests match these filters.</Empty>
        ) : (
          <div className="table-wrap">
            <table className={`table clickable ${loading ? 'is-loading' : ''}`} key={JSON.stringify(q)}>
              <thead>
                <tr><th>Ref</th><th>Request</th><th>Customer</th><th>Status</th><th>Priority</th><th>Assignee</th><th>Appointment</th><th>SLA</th><th /></tr>
              </thead>
              <tbody>
                {data.data.map((r) => {
                  const late = r.preferredDate < today && !['RESOLVED', 'CANCELLED'].includes(r.status);
                  return (
                    <tr key={r.id} onClick={() => navigate(`/requests/${r.id}`)}>
                      <td className="nowrap"><Link to={`/requests/${r.id}`} className="ref" onClick={(e) => e.stopPropagation()}>{r.reference}</Link></td>
                      <td><div className="cell-title">{r.title}</div><div className="muted small">{r.category.name}</div></td>
                      <td>{r.customer.name}<div className="muted small">{r.address.city}</div></td>
                      <td><StatusBadge status={r.status} /></td>
                      <td><PriorityBadge priority={r.priority} /></td>
                      <td>{r.assignee ? <span className="person"><Avatar name={r.assignee.name} size={26} /><span className="small">{r.assignee.name}</span></span> : <span className="muted small">Unassigned</span>}</td>
                      <td className={`nowrap small ${late ? 'late' : ''}`} title={late ? 'Preferred date has passed' : ''}>
                        {late && <Icon name="clock" size={13} />} {fmtDate(r.preferredDate)}
                      </td>
                      <td className="nowrap"><SlaBadge sla={r.sla} /></td>
                      <td className="num"><Icon name="arrowRight" size={16} className="row-arrow" /></td>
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
