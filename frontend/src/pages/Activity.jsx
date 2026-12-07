import { useState } from 'react';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { useLoad } from '../lib/hooks.js';
import { ErrorBanner, Pagination, Skeleton } from '../components/ui.jsx';
import Icon from '../components/Icon.jsx';
import { ActivityList } from './Dashboard.jsx';

const TABS = [['', 'All activity'], ['REQUEST', 'Requests'], ['CUSTOMER', 'Customers']];

export default function Activity() {
  const { isManager } = useAuth();
  const [page, setPage] = useState(1);
  const [entityType, setEntityType] = useState('');
  const { data, error } = useLoad(() => api('/activity', { query: { page, pageSize: 20, entityType } }), [page, entityType]);
  if (!data && !error) return <Skeleton rows={10} />;
  return (
    <>
      <header className="page-head">
        <div>
          <div className="eyebrow"><Icon name="shield" size={14} /> Audit trail</div>
          <h1>Activity history</h1>
          <p className="muted">
            {isManager ? 'Every change in the system — who made it, and exactly when.' : 'Your actions and the history of your requests.'}
          </p>
        </div>
      </header>
      <div className="card">
        <div className="chips">
          {TABS.map(([v, text]) => (
            <button key={v} className={`chip ${entityType === v ? 'on' : ''}`} onClick={() => { setEntityType(v); setPage(1); }}>{text}</button>
          ))}
        </div>
        <ErrorBanner error={error} />
        {data && (
          <div key={`${entityType}-${page}`}>
            <ActivityList items={data.data} />
            <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} />
          </div>
        )}
      </div>
    </>
  );
}
