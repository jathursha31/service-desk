import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import { label, todayIso, useLoad } from '../lib/hooks.js';
import { Avatar, ErrorBanner, Field } from '../components/ui.jsx';
import { useToast } from '../components/Toast.jsx';
import Icon from '../components/Icon.jsx';

const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'];

export default function RequestForm() {
  const navigate = useNavigate();
  const toast = useToast();
  const [params] = useSearchParams();
  const meta = useLoad(() => api('/meta'), []);
  const [form, setForm] = useState({
    customerId: params.get('customerId') || '',
    addressId: '',
    categoryId: '',
    title: '',
    description: '',
    priority: 'MEDIUM',
    preferredDate: '',
  });
  const [customerSearch, setCustomerSearch] = useState('');
  const [customers, setCustomers] = useState([]);
  const [customer, setCustomer] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  // Customer lookup (debounced)
  useEffect(() => {
    const t = setTimeout(() => {
      api('/customers', { query: { search: customerSearch, pageSize: 8 } }).then((r) => setCustomers(r.data)).catch(() => {});
    }, 250);
    return () => clearTimeout(t);
  }, [customerSearch]);

  // Load the chosen customer's addresses
  useEffect(() => {
    if (!form.customerId) return setCustomer(null);
    api(`/customers/${form.customerId}`)
      .then((c) => {
        setCustomer(c);
        setForm((f) => ({ ...f, addressId: String((c.addresses.find((a) => a.isPrimary) || c.addresses[0])?.id || '') }));
      })
      .catch(setError);
  }, [form.customerId]);

  const fe = error?.fieldErrors || {};
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const body = { ...form };
      for (const k of ['customerId', 'addressId', 'categoryId']) body[k] = body[k] ? Number(body[k]) : undefined;
      const created = await api('/requests', { method: 'POST', body });
      toast(`${created.reference} created`);
      navigate(`/requests/${created.id}`);
    } catch (err) {
      setError(err);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <header className="page-head">
        <div>
          <div className="crumbs"><Link to="/requests">Requests</Link> <Icon name="chevronRight" size={12} /> New</div>
          <h1>New service request</h1>
        </div>
      </header>
      <form className="card form" onSubmit={submit} noValidate>
        <ErrorBanner error={error} />
        <h2><Icon name="user" size={17} /> Customer</h2>
        {customer ? (
          <div className="picked">
            <div className="person">
              <Avatar name={customer.name} size={38} />
              <div><strong>{customer.name}</strong><div className="muted small">{customer.email} · {customer.phone}</div></div>
            </div>
            <button type="button" className="btn btn-ghost" onClick={() => setForm({ ...form, customerId: '', addressId: '' })}>Change</button>
          </div>
        ) : (
          <Field label="Find customer" error={fe.customerId} required hint={<>Not registered yet? <Link to="/customers/new">Create a customer</Link></>}>
            <input type="search" value={customerSearch} onChange={(e) => setCustomerSearch(e.target.value)} placeholder="Type a name, email or phone" autoFocus />
            <ul className="picker">
              {customers.map((c) => (
                <li key={c.id}>
                  <button type="button" onClick={() => setForm({ ...form, customerId: String(c.id) })}>
                    <Avatar name={c.name} size={28} /><span><strong>{c.name}</strong> <span className="muted small">{c.email} · {c.primaryCity}</span></span>
                  </button>
                </li>
              ))}
              {customers.length === 0 && <li className="muted">No matching customers.</li>}
            </ul>
          </Field>
        )}
        {customer && (
          <Field label="Service address" error={fe.addressId} required>
            <select value={form.addressId} onChange={set('addressId')}>
              {customer.addresses.map((a) => (
                <option key={a.id} value={a.id}>{a.label}: {a.line1}, {a.city}</option>
              ))}
            </select>
          </Field>
        )}

        <h2><Icon name="requests" size={17} /> Request</h2>
        <div className="form-grid">
          <Field label="Title" error={fe.title} required>
            <input value={form.title} onChange={set('title')} placeholder="Short summary, e.g. AC not cooling" />
          </Field>
          <Field label="Category" error={fe.categoryId} required>
            <select value={form.categoryId} onChange={set('categoryId')}>
              <option value="">Choose…</option>
              {(meta.data?.categories || []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
          <Field label="Priority" error={fe.priority} required>
            <select value={form.priority} onChange={set('priority')}>
              {PRIORITIES.map((p) => <option key={p} value={p}>{label(p)}</option>)}
            </select>
          </Field>
          <Field label="Preferred appointment date" error={fe.preferredDate} required>
            <input type="date" min={todayIso()} value={form.preferredDate} onChange={set('preferredDate')} />
          </Field>
        </div>
        <Field label="Description" error={fe.description} required>
          <textarea rows={5} value={form.description} onChange={set('description')} placeholder="What is the problem? Any access instructions?" />
        </Field>
        <div className="form-actions">
          <Link className="btn btn-ghost" to="/requests">Cancel</Link>
          <button className="btn btn-primary" disabled={busy}>{busy ? <span className="spinner" /> : <Icon name="check" size={16} strokeWidth={2.6} />} Create request</button>
        </div>
      </form>
    </>
  );
}
