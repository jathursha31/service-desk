import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import { fmtDate, useLoad } from '../lib/hooks.js';
import { Avatar, Empty, ErrorBanner, Pagination, Skeleton } from '../components/ui.jsx';
import Icon from '../components/Icon.jsx';

export default function Customers() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const search = params.get('search') || '';
  const city = params.get('city') || '';
  const sort = params.get('sort') || 'name';
  const page = Number(params.get('page') || 1);
  const [term, setTerm] = useState(search);

  const update = (patch) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) (v ? next.set(k, v) : next.delete(k));
    if (!('page' in patch)) next.delete('page');
    setParams(next, { replace: true });
  };

  useEffect(() => {
    const t = setTimeout(() => term !== search && update({ search: term }), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [term]);

  const cities = useLoad(() => api('/customers/cities'), []);
  const { data, error, loading } = useLoad(
    () => api('/customers', { query: { search, city, sort, page, pageSize: 10 } }),
    [search, city, sort, page]
  );

  if (!data && loading) return <Skeleton rows={8} />;

  return (
    <>
      <header className="page-head">
        <div>
          <div className="eyebrow"><Icon name="customers" size={14} /> Directory</div>
          <h1>Customers</h1>
          <p className="muted">{data ? `${data.total} customer${data.total === 1 ? '' : 's'}` : ''} with contact details and service addresses.</p>
        </div>
        <Link className="btn btn-primary" to="/customers/new"><Icon name="userPlus" size={16} /> New customer</Link>
      </header>

      <div className="card">
        <div className="filters">
          <div className="search-box">
            <Icon name="search" size={16} />
            <input type="search" placeholder="Search name, email, phone, company…" value={term} onChange={(e) => setTerm(e.target.value)} aria-label="Search customers" />
          </div>
          <select value={city} onChange={(e) => update({ city: e.target.value })} aria-label="Filter by city">
            <option value="">All cities</option>
            {(cities.data?.data || []).map((c) => <option key={c}>{c}</option>)}
          </select>
          <select value={sort} onChange={(e) => update({ sort: e.target.value })} aria-label="Sort">
            <option value="name">Name A–Z</option>
            <option value="-name">Name Z–A</option>
            <option value="-createdAt">Newest first</option>
            <option value="createdAt">Oldest first</option>
          </select>
          {(search || city) && (
            <button className="btn btn-ghost" onClick={() => { setTerm(''); update({ search: '', city: '' }); }}><Icon name="x" size={14} /> Clear</button>
          )}
        </div>

        <ErrorBanner error={error} />
        {data && (data.data.length === 0 ? (
          <Empty icon="search">No customers match these filters.</Empty>
        ) : (
          <div className="table-wrap">
            <table className={`table clickable ${loading ? 'is-loading' : ''}`} key={`${search}|${city}|${sort}|${page}`}>
              <thead>
                <tr><th>Customer</th><th>Contact</th><th>City</th><th className="num">Open requests</th><th>Since</th><th /></tr>
              </thead>
              <tbody>
                {data.data.map((c) => (
                  <tr key={c.id} onClick={() => navigate(`/customers/${c.id}`)}>
                    <td>
                      <span className="person">
                        <Avatar name={c.name} size={36} />
                        <span>
                          <Link to={`/customers/${c.id}`} className="cell-title" onClick={(e) => e.stopPropagation()}>{c.name}</Link>
                          {c.company && c.company !== c.name && <div className="muted small">{c.company}</div>}
                        </span>
                      </span>
                    </td>
                    <td>
                      <div className="small">{c.email}</div>
                      <div className="muted small nowrap">{c.phone}</div>
                    </td>
                    <td><span className="row" style={{ gap: 6 }}><Icon name="mapPin" size={14} className="muted" />{c.primaryCity}</span></td>
                    <td className="num">{c.openRequests ? <span className="badge status-OPEN">{c.openRequests}</span> : <span className="muted">—</span>}</td>
                    <td className="nowrap muted small">{fmtDate(c.createdAt)}</td>
                    <td className="num"><Icon name="arrowRight" size={16} className="row-arrow" /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
        {data && <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={(p) => update({ page: String(p) })} />}
      </div>
    </>
  );
}
