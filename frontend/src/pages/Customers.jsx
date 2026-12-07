import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import { fmtDate, useLoad } from '../lib/hooks.js';
import { Empty, ErrorBanner, Pagination } from '../components/ui.jsx';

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

  // Debounced search box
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

  return (
    <>
      <header className="page-head">
        <div>
          <h1>Customers</h1>
          <p className="muted">Customer profiles with contact details and service addresses.</p>
        </div>
        <Link className="btn btn-primary" to="/customers/new">New customer</Link>
      </header>

      <div className="card">
        <div className="filters">
          <input type="search" placeholder="Search name, email, phone, company…" value={term} onChange={(e) => setTerm(e.target.value)} aria-label="Search customers" />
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
            <button className="btn btn-ghost" onClick={() => { setTerm(''); update({ search: '', city: '' }); }}>Clear</button>
          )}
        </div>

        <ErrorBanner error={error} />
        {data && (data.data.length === 0 ? (
          <Empty>No customers match these filters.</Empty>
        ) : (
          <div className="table-wrap">
            <table className={`table clickable ${loading ? 'is-loading' : ''}`}>
              <thead>
                <tr><th>Name</th><th>Email</th><th>Phone</th><th>City</th><th className="num">Open requests</th><th>Since</th></tr>
              </thead>
              <tbody>
                {data.data.map((c) => (
                  <tr key={c.id} onClick={() => navigate(`/customers/${c.id}`)}>
                    <td>
                      <Link to={`/customers/${c.id}`} onClick={(e) => e.stopPropagation()}>{c.name}</Link>
                      {c.company && c.company !== c.name && <div className="muted small">{c.company}</div>}
                    </td>
                    <td>{c.email}</td>
                    <td className="nowrap">{c.phone}</td>
                    <td>{c.primaryCity}</td>
                    <td className="num">{c.openRequests || <span className="muted">0</span>}</td>
                    <td className="nowrap">{fmtDate(c.createdAt)}</td>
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
