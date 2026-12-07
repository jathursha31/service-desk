import { useState } from 'react';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { useLoad } from '../lib/hooks.js';
import { ErrorBanner, Loading, Pagination } from '../components/ui.jsx';
import { ActivityList } from './Dashboard.jsx';

export default function Activity() {
  const { isManager } = useAuth();
  const [page, setPage] = useState(1);
  const [entityType, setEntityType] = useState('');
  const { data, error } = useLoad(() => api('/activity', { query: { page, pageSize: 20, entityType } }), [page, entityType]);
  return (
    <>
      <header className="page-head">
        <div>
          <h1>Activity history</h1>
          <p className="muted">
            {isManager ? 'Every change in the system, with who made it and when.' : 'Your actions and the history of your requests.'}
          </p>
        </div>
      </header>
      <div className="card">
        <div className="filters">
          <select value={entityType} onChange={(e) => { setEntityType(e.target.value); setPage(1); }} aria-label="Type">
            <option value="">All activity</option>
            <option value="REQUEST">Requests</option>
            <option value="CUSTOMER">Customers</option>
          </select>
        </div>
        <ErrorBanner error={error} />
        {!data ? <Loading /> : (
          <>
            <ActivityList items={data.data} />
            <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} />
          </>
        )}
      </div>
    </>
  );
}
