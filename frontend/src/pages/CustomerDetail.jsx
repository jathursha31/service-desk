import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { fmtDate, useLoad } from '../lib/hooks.js';
import { Avatar, Empty, ErrorBanner, Modal, PriorityBadge, Skeleton, StatusBadge } from '../components/ui.jsx';
import { useToast } from '../components/Toast.jsx';
import Icon from '../components/Icon.jsx';
import AddressFields, { emptyAddress } from '../components/AddressFields.jsx';
import { ActivityList } from './Dashboard.jsx';

export default function CustomerDetail() {
  const { id } = useParams();
  const { isManager } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const customer = useLoad(() => api(`/customers/${id}`), [id]);
  const requests = useLoad(() => api('/requests', { query: { customerId: id, pageSize: 50 } }), [id]);
  const history = useLoad(() => api(`/customers/${id}/activity`), [id]);
  const [editing, setEditing] = useState(null); // address being added/edited
  const [actionError, setActionError] = useState(null);

  if (customer.loading && !customer.data) return <Skeleton rows={6} />;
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
      toast(`Address “${a.label}” removed`);
    } catch (err) {
      setActionError(err);
    }
  };

  const removeCustomer = async () => {
    if (!confirm(`Delete ${c.name}? This cannot be undone.`)) return;
    setActionError(null);
    try {
      await api(`/customers/${id}`, { method: 'DELETE' });
      toast(`${c.name} deleted`);
      navigate('/customers');
    } catch (err) {
      setActionError(err);
    }
  };

  return (
    <>
      <header className="page-head">
        <div>
          <div className="crumbs"><Link to="/customers">Customers</Link> <Icon name="chevronRight" size={12} /> Profile</div>
          <div className="profile">
            <Avatar name={c.name} size={64} />
            <div>
              <h1>{c.name}</h1>
              <div className="row muted small">
                {c.company && <span className="row" style={{ gap: 4 }}><Icon name="building" size={13} />{c.company}</span>}
                <span className="row" style={{ gap: 4 }}><Icon name="mapPin" size={13} />{c.addresses.length} address{c.addresses.length === 1 ? '' : 'es'}</span>
                <span className="row" style={{ gap: 4 }}><Icon name="requests" size={13} />{requests.data?.total ?? '…'} request(s)</span>
              </div>
            </div>
          </div>
        </div>
        <div className="row">
          {isManager && <button className="btn btn-ghost danger" onClick={removeCustomer}><Icon name="trash" size={15} /> Delete</button>}
          <Link className="btn" to={`/customers/${id}/edit`}><Icon name="edit" size={15} /> Edit</Link>
          <Link className="btn btn-primary" to={`/requests/new?customerId=${id}`}><Icon name="plus" size={15} strokeWidth={2.5} /> New request</Link>
        </div>
      </header>
      <ErrorBanner error={actionError} />

      <section className="grid-2">
        <div className="card">
          <h2>Contact</h2>
          <dl className="dl">
            <dt><Icon name="mail" size={14} /> Email</dt><dd><a href={`mailto:${c.email}`}>{c.email}</a></dd>
            <dt><Icon name="phone" size={14} /> Phone</dt><dd><a href={`tel:${c.phone.replace(/\s/g, '')}`}>{c.phone}</a></dd>
            <dt><Icon name="calendar" size={14} /> Customer since</dt><dd>{fmtDate(c.createdAt)}</dd>
            {c.notes && (<><dt><Icon name="message" size={14} /> Notes</dt><dd className="pre">{c.notes}</dd></>)}
          </dl>
        </div>
        <div className="card">
          <div className="card-head">
            <h2>Service addresses</h2>
            <button className="btn" onClick={() => setEditing({ ...emptyAddress(), label: '' })}><Icon name="plus" size={15} /> Add</button>
          </div>
          <ul className="addresses">
            {c.addresses.map((a) => (
              <li key={a.id}>
                <div className="row" style={{ alignItems: 'flex-start', gap: 12, flexWrap: 'nowrap' }}>
                  <span className="addr-icon"><Icon name="mapPin" size={17} /></span>
                  <div>
                  <strong>{a.label}</strong> {a.isPrimary && <span className="badge primary-tag">Primary</span>}
                  <div>{[a.line1, a.line2].filter(Boolean).join(', ')}</div>
                  <div className="muted">{[a.city, a.state, a.postalCode, a.country].filter(Boolean).join(', ')}</div>
                  </div>
                </div>
                <div className="row">
                  <button className="btn-close" title="Edit address" aria-label="Edit address" onClick={() => setEditing(a)}><Icon name="edit" size={16} /></button>
                  <button className="btn-close danger" title="Remove address" aria-label="Remove address" onClick={() => removeAddress(a)}><Icon name="trash" size={16} /></button>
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
                  <td><Link to={`/requests/${r.id}`} className="ref">{r.reference}</Link></td>
                  <td>{r.title}</td>
                  <td><StatusBadge status={r.status} /></td>
                  <td><PriorityBadge priority={r.priority} /></td>
                  <td>{fmtDate(r.preferredDate)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <Empty icon="requests">No service requests{isManager ? '' : ' that you can see'} for this customer yet.</Empty>
        )}
      </section>

      <section className="card">
        <h2>History</h2>
        {history.data && <ActivityList items={history.data.data} />}
      </section>

      {editing && (
        <AddressModal customerId={id} address={editing} onClose={() => setEditing(null)} onSaved={(u) => { refresh(u); setEditing(null); toast('Address saved'); }} />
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
    <Modal title={isNew ? 'Add address' : 'Edit address'} icon="mapPin" onClose={onClose}>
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
