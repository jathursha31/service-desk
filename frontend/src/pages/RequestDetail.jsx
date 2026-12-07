import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { fmtDate, fmtDateTime, label, todayIso, useLoad } from '../lib/hooks.js';
import { ErrorBanner, Field, Loading, Modal, PriorityBadge, StatusBadge } from '../components/ui.jsx';
import { ActivityList } from './Dashboard.jsx';

const FLOW = ['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'RESOLVED'];
const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'];

export default function RequestDetail() {
  const { id } = useParams();
  const { isManager } = useAuth();
  const req = useLoad(() => api(`/requests/${id}`), [id]);
  const [dialog, setDialogState] = useState(null); // 'assign' | 'resolve' | 'cancel' | 'edit' | 'start'
  const [note, setNote] = useState('');
  const [actionError, setActionError] = useState(null);
  const setDialog = (d) => {
    setActionError(null);
    setDialogState(d);
  };

  if (req.loading && !req.data) return <Loading />;
  if (req.error)
    return (
      <>
        <div className="crumbs"><Link to="/requests">Requests</Link> /</div>
        <ErrorBanner error={req.error} />
      </>
    );
  const r = req.data;
  const can = (a) => r.allowedActions.includes(a);

  const run = async (fn) => {
    setActionError(null);
    try {
      req.setData(await fn());
      setDialogState(null);
      return true;
    } catch (err) {
      setActionError(err);
      if (err.status === 409) req.reload();
      return false;
    }
  };

  const addNote = async (e) => {
    e.preventDefault();
    if (await run(() => api(`/requests/${id}/notes`, { method: 'POST', body: { note } }))) setNote('');
  };

  const step = r.status === 'CANCELLED' ? -1 : FLOW.indexOf(r.status);

  return (
    <>
      <header className="page-head">
        <div>
          <div className="crumbs"><Link to="/requests">Requests</Link> / {r.reference}</div>
          <h1>{r.title}</h1>
          <div className="row">
            <StatusBadge status={r.status} /> <PriorityBadge priority={r.priority} />
            <span className="muted">{r.category.name}</span>
          </div>
        </div>
        <div className="row actions">
          {can('edit') && <button className="btn" onClick={() => setDialog('edit')}>Edit</button>}
          {can('assign') && <button className="btn" onClick={() => setDialog('assign')}>{r.assignee ? 'Reassign' : 'Assign'}</button>}
          {can('start') && <button className="btn btn-primary" onClick={() => setDialog('start')}>Start work</button>}
          {can('resolve') && <button className="btn btn-success" onClick={() => setDialog('resolve')}>Resolve</button>}
          {can('cancel') && <button className="btn btn-ghost danger" onClick={() => setDialog('cancel')}>Cancel request</button>}
        </div>
      </header>
      <ErrorBanner error={dialog ? null : actionError} />

      <ol className={`stepper ${r.status === 'CANCELLED' ? 'cancelled' : ''}`}>
        {FLOW.map((s, i) => (
          <li key={s} className={i < step ? 'done' : i === step ? 'current' : ''}>{label(s)}</li>
        ))}
        {r.status === 'CANCELLED' && <li className="current cancel">Cancelled</li>}
      </ol>

      <section className="grid-2">
        <div className="card">
          <h2>Details</h2>
          <p className="pre">{r.description}</p>
          <dl className="dl">
            <dt>Preferred date</dt>
            <dd className={r.preferredDate < todayIso() && !['RESOLVED', 'CANCELLED'].includes(r.status) ? 'late' : ''}>{fmtDate(r.preferredDate)}</dd>
            <dt>Assigned to</dt><dd>{r.assignee ? r.assignee.name : <span className="muted">Unassigned</span>}</dd>
            <dt>Created</dt><dd>{fmtDateTime(r.createdAt)} by {r.createdBy.name}</dd>
            <dt>Last update</dt><dd>{fmtDateTime(r.updatedAt)}</dd>
            {r.resolutionNote && (<><dt>Resolution</dt><dd className="pre">{r.resolutionNote}<div className="muted small">{fmtDateTime(r.resolvedAt)}</div></dd></>)}
            {r.cancelReason && (<><dt>Cancel reason</dt><dd className="pre">{r.cancelReason}<div className="muted small">{fmtDateTime(r.cancelledAt)}</div></dd></>)}
          </dl>
        </div>
        <div className="card">
          <h2>Customer</h2>
          <dl className="dl">
            <dt>Name</dt><dd><Link to={`/customers/${r.customer.id}`}>{r.customer.name}</Link></dd>
            <dt>Email</dt><dd>{r.customer.email}</dd>
            <dt>Phone</dt><dd>{r.customer.phone}</dd>
            <dt>Service address</dt>
            <dd>
              <strong>{r.address.label}</strong>
              <div>{[r.address.line1, r.address.line2].filter(Boolean).join(', ')}</div>
              <div className="muted">{[r.address.city, r.address.state, r.address.postalCode, r.address.country].filter(Boolean).join(', ')}</div>
            </dd>
          </dl>
        </div>
      </section>

      <section className="card">
        <h2>Activity history</h2>
        {can('note') && (
          <form className="note-form" onSubmit={addNote}>
            <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Add a note to the history…" aria-label="Note" />
            <button className="btn" disabled={!note.trim()}>Add note</button>
          </form>
        )}
        <ActivityList items={r.history} />
      </section>

      {dialog === 'assign' && <AssignDialog r={r} onClose={() => setDialog(null)} run={run} error={actionError} />}
      {dialog === 'edit' && <EditDialog r={r} onClose={() => setDialog(null)} run={run} error={actionError} />}
      {['start', 'resolve', 'cancel'].includes(dialog) && (
        <StatusDialog kind={dialog} r={r} onClose={() => setDialog(null)} run={run} error={actionError} isManager={isManager} />
      )}
    </>
  );
}

function AssignDialog({ r, onClose, run, error }) {
  const staff = useLoad(() => api('/users', { query: { role: 'STAFF' } }), []);
  const [assigneeId, setAssigneeId] = useState('');
  const [note, setNote] = useState('');
  const submit = (e) => {
    e.preventDefault();
    run(() => api(`/requests/${r.id}/assign`, { method: 'POST', body: { assigneeId: Number(assigneeId) || undefined, note } }));
  };
  return (
    <Modal title={r.assignee ? 'Reassign request' : 'Assign request'} onClose={onClose}>
      <form onSubmit={submit} noValidate>
        <ErrorBanner error={error} />
        {r.status === 'IN_PROGRESS' && <p className="muted">Reassigning moves the request back to “Assigned” for the new staff member.</p>}
        <Field label="Staff member" error={error?.fieldErrors?.assigneeId} required>
          <select value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)} autoFocus>
            <option value="">Choose…</option>
            {(staff.data?.data || []).map((u) => (
              <option key={u.id} value={u.id} disabled={u.id === r.assignee?.id}>{u.name}{u.id === r.assignee?.id ? ' (current)' : ''}</option>
            ))}
          </select>
        </Field>
        <Field label="Note (optional)">
          <input value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        <div className="form-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Close</button>
          <button className="btn btn-primary">Assign</button>
        </div>
      </form>
    </Modal>
  );
}

const STATUS_DIALOG = {
  start: { title: 'Start work', status: 'IN_PROGRESS', noteLabel: 'Note (optional)', button: 'Start work', cls: 'btn-primary' },
  resolve: { title: 'Resolve request', status: 'RESOLVED', noteLabel: 'Resolution note', button: 'Mark resolved', cls: 'btn-success', required: true },
  cancel: { title: 'Cancel request', status: 'CANCELLED', noteLabel: 'Reason for cancelling', button: 'Cancel request', cls: 'btn-danger', required: true },
};

function StatusDialog({ kind, r, onClose, run, error }) {
  const cfg = STATUS_DIALOG[kind];
  const [note, setNote] = useState('');
  const submit = (e) => {
    e.preventDefault();
    run(() => api(`/requests/${r.id}/status`, { method: 'POST', body: { status: cfg.status, note } }));
  };
  return (
    <Modal title={cfg.title} onClose={onClose}>
      <form onSubmit={submit} noValidate>
        <ErrorBanner error={error} />
        <p>
          <StatusBadge status={r.status} /> → <StatusBadge status={cfg.status} />
        </p>
        <Field label={cfg.noteLabel} error={error?.fieldErrors?.note} required={cfg.required}>
          <textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} autoFocus />
        </Field>
        {kind !== 'start' && <p className="muted small">This is final and cannot be undone.</p>}
        <div className="form-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Close</button>
          <button className={`btn ${cfg.cls}`}>{cfg.button}</button>
        </div>
      </form>
    </Modal>
  );
}

function EditDialog({ r, onClose, run, error }) {
  const meta = useLoad(() => api('/meta'), []);
  const customer = useLoad(() => api(`/customers/${r.customer.id}`), [r.customer.id]);
  const [form, setForm] = useState({
    title: r.title,
    description: r.description,
    priority: r.priority,
    preferredDate: r.preferredDate,
    categoryId: String(r.category.id),
    addressId: String(r.address.id),
  });
  const fe = error?.fieldErrors || {};
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const submit = (e) => {
    e.preventDefault();
    const body = { ...form, categoryId: Number(form.categoryId), addressId: Number(form.addressId) };
    run(() => api(`/requests/${r.id}`, { method: 'PATCH', body }));
  };
  return (
    <Modal title={`Edit ${r.reference}`} onClose={onClose}>
      <form onSubmit={submit} noValidate>
        <ErrorBanner error={error} />
        <Field label="Title" error={fe.title} required><input value={form.title} onChange={set('title')} /></Field>
        <div className="form-grid">
          <Field label="Priority" error={fe.priority} required>
            <select value={form.priority} onChange={set('priority')}>
              {PRIORITIES.map((p) => <option key={p} value={p}>{label(p)}</option>)}
            </select>
          </Field>
          <Field label="Preferred date" error={fe.preferredDate} required>
            <input type="date" value={form.preferredDate} onChange={set('preferredDate')} />
          </Field>
          <Field label="Category" error={fe.categoryId} required>
            <select value={form.categoryId} onChange={set('categoryId')}>
              {(meta.data?.categories || []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
          <Field label="Service address" error={fe.addressId} required>
            <select value={form.addressId} onChange={set('addressId')}>
              {(customer.data?.addresses || [r.address]).map((a) => <option key={a.id} value={a.id}>{a.label}: {a.line1}, {a.city}</option>)}
            </select>
          </Field>
        </div>
        <Field label="Description" error={fe.description} required>
          <textarea rows={4} value={form.description} onChange={set('description')} />
        </Field>
        <div className="form-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Close</button>
          <button className="btn btn-primary">Save</button>
        </div>
      </form>
    </Modal>
  );
}
