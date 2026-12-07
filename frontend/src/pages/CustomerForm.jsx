import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import { ErrorBanner, Field, Skeleton } from '../components/ui.jsx';
import { useToast } from '../components/Toast.jsx';
import Icon from '../components/Icon.jsx';
import AddressFields, { emptyAddress, errorsFor } from '../components/AddressFields.jsx';

const blank = { name: '', email: '', phone: '', company: '', notes: '', addresses: [{ ...emptyAddress(), isPrimary: true }] };

export default function CustomerForm() {
  const { id } = useParams();
  const editing = !!id;
  const navigate = useNavigate();
  const toast = useToast();
  const [form, setForm] = useState(editing ? null : blank);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!editing) return;
    api(`/customers/${id}`)
      .then((c) => setForm({ name: c.name, email: c.email, phone: c.phone, company: c.company || '', notes: c.notes || '' }))
      .catch(setError);
  }, [id, editing]);

  if (!form) return error ? <ErrorBanner error={error} /> : <Skeleton rows={6} />;
  const fe = error?.fieldErrors || {};
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const saved = editing
        ? await api(`/customers/${id}`, { method: 'PUT', body: form })
        : await api('/customers', { method: 'POST', body: form });
      toast(editing ? 'Customer updated' : `${saved.name} added to customers`);
      navigate(`/customers/${saved.id}`);
    } catch (err) {
      setError(err);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setBusy(false);
    }
  };

  const setAddress = (i, a) => {
    const addresses = form.addresses.map((x, j) => (j === i ? a : a.isPrimary && !x.isPrimary ? x : a.isPrimary ? { ...x, isPrimary: false } : x));
    setForm({ ...form, addresses });
  };

  return (
    <>
      <header className="page-head">
        <div>
          <div className="crumbs"><Link to="/customers">Customers</Link> <Icon name="chevronRight" size={12} /> {editing ? 'Edit' : 'New'}</div>
          <h1>{editing ? `Edit ${form.name || 'customer'}` : 'New customer'}</h1>
        </div>
      </header>
      <form className="card form" onSubmit={submit} noValidate>
        <ErrorBanner error={error} />
        <h2><Icon name="user" size={17} /> Contact details</h2>
        <div className="form-grid">
          <Field label="Full name" error={fe.name} required>
            <input value={form.name} onChange={set('name')} autoFocus />
          </Field>
          <Field label="Email" error={fe.email} required hint="Must be unique">
            <input type="email" value={form.email} onChange={set('email')} />
          </Field>
          <Field label="Phone" error={fe.phone} required>
            <input type="tel" value={form.phone} onChange={set('phone')} placeholder="+94 77 123 4567" />
          </Field>
          <Field label="Company" error={fe.company}>
            <input value={form.company} onChange={set('company')} />
          </Field>
        </div>
        <Field label="Notes" error={fe.notes}>
          <textarea rows={3} value={form.notes} onChange={set('notes')} />
        </Field>

        {!editing && (
          <>
            <div className="card-head">
              <h2 style={{ margin: 0 }}><Icon name="mapPin" size={17} /> Service addresses</h2>
              <button type="button" className="btn" onClick={() => setForm({ ...form, addresses: [...form.addresses, emptyAddress()] })} disabled={form.addresses.length >= 10}>
                <Icon name="plus" size={15} /> Add address
              </button>
            </div>
            {fe.addresses && <div className="field-error">{fe.addresses}</div>}
            {form.addresses.map((a, i) => (
              <fieldset key={i} className="address-box">
                <legend>Address {i + 1}</legend>
                <AddressFields value={a} onChange={(v) => setAddress(i, v)} errors={errorsFor(fe, `addresses.${i}.`)} />
                {form.addresses.length > 1 && (
                  <button type="button" className="btn btn-ghost danger" onClick={() => setForm({ ...form, addresses: form.addresses.filter((_, j) => j !== i) })}>
                    Remove address
                  </button>
                )}
              </fieldset>
            ))}
          </>
        )}
        {editing && <p className="muted">Manage service addresses from the customer page.</p>}

        <div className="form-actions">
          <Link className="btn btn-ghost" to={editing ? `/customers/${id}` : '/customers'}>Cancel</Link>
          <button className="btn btn-primary" disabled={busy}>{busy ? <span className="spinner" /> : <Icon name="check" size={16} strokeWidth={2.6} />} {editing ? 'Save changes' : 'Create customer'}</button>
        </div>
      </form>
    </>
  );
}
