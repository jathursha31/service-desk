import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { fmtDate, useLoad } from '../lib/hooks.js';
import { ErrorBanner, Loading, Modal, PriorityBadge, StatusBadge } from '../components/ui.jsx';
import AddressFields, { emptyAddress } from '../components/AddressFields.jsx';
import { ActivityList } from './Dashboard.jsx';

export default function CustomerDetail() {
  const { id } = useParams();
  const { isManager } = useAuth();
  const navigate = useNavigate();
  const customer = useLoad(() => api(`/customers/${id}`), [id]);
  const requests = useLoad(() => api('/requests', { query: { customerId: id, pageSize: 50 } }), [id]);
  const history = useLoad(() => api(`/customers/${id}/activity`), [id]);
  const [editing, setEditing] = useState(null); // address being added/edited
  const [actionError, setActionError] = useState(null);

  if (customer.loading && !customer.data) return <Loading />;
  if (customer.error) return <ErrorBanner error={customer.error} />;
  const c = customer.data;

  const refresh = (updated) => {
    customer.setData(updated);
    history.reload();
  };

  const removeAddress = async (a) => {
    if (!confirm(`Remove address "${a.label}"?`)) return;
    setActionError(null);
    try {
      refresh(await api(`/customers/${id}/addresses/${a.id}`, { method: 'DELETE' }));
    } catch (err) {
      setActionError(err);
    }
  };

  const removeCustomer = async () => {
    if (!confirm(`Delete ${c.name}? This cannot be undone.`)) return;
    setActionError(null);
    try {
      await api(`/customers/${id}`, { method: 'DELETE' });
      navigate('/customers');
    } catch (err) {
      setActionError(err);
    }
  };

  return (
    <>
      <header className="page-head">
        <div>
          <div className="crumbs"><Link to="/customers">Customers</Link> /</div>
          <h1>{c.name}</h1>
          {c.company && <p className="muted">{c.company}</p>}
        </div>
        <div className="row">
          {isManager && <button className="btn btn-ghost danger" onClick={removeCustomer}>Delete</button>}
          <Link className="btn" to={`/customers/${id}/edit`}>Edit</Link>
          <Link className="btn btn-primary" to={`/requests/new?customerId=${id}`}>New request</Link>
        </div>
      </header>
      <ErrorBanner error={actionError} />

      <section className="grid-2">
        <div className="card">
          <h2>Contact</h2>
          <dl className="dl">
            <dt>Email</dt><dd><a href={`mailto:${c.email}`}>{c.email}</a></dd>
            <dt>Phone</dt><dd>{c.phone}</dd>
            <dt>Customer since</dt><dd>{fmtDate(c.createdAt)}</dd>
            {c.notes && (<><dt>Notes</dt><dd className="pre">{c.notes}</dd></>)}
          </dl>
        </div>
        <div className="card">
          <div className="card-head">
            <h2>Service addresses</h2>
            <button className="btn" onClick={() => setEditing({ ...emptyAddress(), label: '' })}>Add</button>
          </div>
          <ul className="addresses">
            {c.addresses.map((a) => (
              <li key={a.id}>
                <div>
                  <strong>{a.label}</strong> {a.isPrimary && <span className="badge">Primary</span>}
                  <div>{[a.line1, a.line2].filter(Boolean).join(', ')}</div>
                  <div className="muted">{[a.city, a.state, a.postalCode, a.country].filter(Boolean).join(', ')}</div>
                </div>
                <div className="row">
                  <button className="btn btn-ghost" onClick={() => setEditing(a)}>Edit</button>
                  <button className="btn btn-ghost danger" onClick={() => removeAddress(a)}>Remove</button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="card">
        <h2>Service requests</h2>
        {requests.data?.data.length ? (
          <table className="table">
            <thead><tr><th>Ref</th><th>Title</th><th>Status</th><th>Priority</th><th>Preferred date</th></tr></thead>
            <tbody>
              {requests.data.data.map((r) => (
                <tr key={r.id}>
                  <td><Link to={`/requests/${r.id}`}>{r.reference}</Link></td>
                  <td>{r.title}</td>
                  <td><StatusBadge status={r.status} /></td>
                  <td><PriorityBadge priority={r.priority} /></td>
                  <td>{fmtDate(r.preferredDate)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="muted">No service requests{isManager ? '' : ' that you can see'} for this customer.</p>
        )}
      </section>

      <section className="card">
        <h2>History</h2>
        {history.data && <ActivityList items={history.data.data} />}
      </section>

      {editing && (
        <AddressModal customerId={id} address={editing} onClose={() => setEditing(null)} onSaved={(u) => { refresh(u); setEditing(null); }} />
      )}
    </>
  );
}

function AddressModal({ customerId, address, onClose, onSaved }) {
  const [value, setValue] = useState(address);
  const [error, setError] = useState(null);
  const isNew = !address.id;
  const save = async (e) => {
    e.preventDefault();
    try {
      const body = { label: value.label, line1: value.line1, line2: value.line2, city: value.city, state: value.state, postalCode: value.postalCode, country: value.country, isPrimary: !!value.isPrimary };
      onSaved(
        isNew
          ? await api(`/customers/${customerId}/addresses`, { method: 'POST', body })
          : await api(`/customers/${customerId}/addresses/${address.id}`, { method: 'PUT', body })
      );
    } catch (err) {
      setError(err);
    }
  };
  return (
    <Modal title={isNew ? 'Add address' : 'Edit address'} onClose={onClose}>
      <form onSubmit={save} noValidate>
        <ErrorBanner error={error} />
        <AddressFields value={value} onChange={setValue} errors={error?.fieldErrors} />
        <div className="form-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary">Save</button>
        </div>
      </form>
    </Modal>
  );
}
