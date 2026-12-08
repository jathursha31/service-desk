import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { fmtDate, fmtDateTime, label, todayIso, useLoad } from '../lib/hooks.js';
import { Avatar, ErrorBanner, Field, Modal, PriorityBadge, Skeleton, StatusBadge } from '../components/ui.jsx';
import { useToast } from '../components/Toast.jsx';
import Icon from '../components/Icon.jsx';
import { ActivityList } from './Dashboard.jsx';
import { SlaMeter, Stars } from '../components/Sla.jsx';

const FLOW = ['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'RESOLVED'];
const FLOW_ICON = { OPEN: 'inbox', ASSIGNED: 'userPlus', IN_PROGRESS: 'play', RESOLVED: 'check' };
const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'];

/** A short burst of confetti; skipped when the user prefers reduced motion. */
export function celebrate() {
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  const box = document.createElement('div');
  box.className = 'confetti';
  const colors = ['#14553f', '#c9a24a', '#1f8a5b', '#e9d29a', '#b8893a', '#2f7ea1'];
  for (let i = 0; i < 90; i++) {
    const p = document.createElement('i');
    p.style.left = `${Math.random() * 100}%`;
    p.style.background = colors[i % colors.length];
    p.style.setProperty('--x', `${(Math.random() - 0.5) * 300}px`);
    p.style.setProperty('--r', `${360 + Math.random() * 720}deg`);
    p.style.setProperty('--d', `${1.6 + Math.random() * 1.6}s`);
    p.style.animationDelay = `${Math.random() * 0.3}s`;
    box.appendChild(p);
  }
  document.body.appendChild(box);
  setTimeout(() => box.remove(), 3800);
}

export default function RequestDetail() {
  const { id } = useParams();
  const { isManager } = useAuth();
  const toast = useToast();
  const req = useLoad(() => api(`/requests/${id}`), [id]);
  const [dialog, setDialogState] = useState(null); // 'assign' | 'resolve' | 'cancel' | 'edit' | 'start' | 'feedback'
  const [note, setNote] = useState('');
  const [actionError, setActionError] = useState(null);
  const setDialog = (d) => {
    setActionError(null);
    setDialogState(d);
  };

  if (req.loading && !req.data) return <Skeleton rows={8} />;
  if (req.error)
    return (
      <>
        <div className="crumbs"><Link to="/requests">Requests</Link> /</div>
        <ErrorBanner error={req.error} />
        <div className="card"><div className="empty"><span className="empty-icon"><Icon name="shield" size={26} /></span>
          <div><strong>{req.error.status === 403 ? 'This request belongs to someone else' : 'Request not available'}</strong>
          <div className="muted">{req.error.status === 403 ? 'Staff can only open requests assigned to them. Ask a manager if you need access.' : ''}</div></div>
          <Link to="/requests" className="btn">Back to requests</Link></div></div>
      </>
    );
  const r = req.data;
  const can = (a) => r.allowedActions.includes(a);

  const run = async (fn, success) => {
    setActionError(null);
    try {
      const updated = await fn();
      req.setData(updated);
      setDialogState(null);
      if (success) toast(success);
      if (updated.status === 'RESOLVED' && r.status !== 'RESOLVED') celebrate();
      return true;
    } catch (err) {
      setActionError(err);
      if (err.status === 409) req.reload();
      return false;
    }
  };

  const addNote = async (e) => {
    e.preventDefault();
    if (await run(() => api(`/requests/${id}/notes`, { method: 'POST', body: { note } }), 'Note added to the history')) setNote('');
  };

  const step = r.status === 'CANCELLED' ? -1 : FLOW.indexOf(r.status);
  const late = r.preferredDate < todayIso() && !['RESOLVED', 'CANCELLED'].includes(r.status);

  return (
    <>
      <header className="page-head">
        <div>
          <div className="crumbs"><Link to="/requests">Requests</Link> <Icon name="chevronRight" size={12} /> <span className="ref">{r.reference}</span></div>
          <h1>{r.title}</h1>
          <div className="row">
            <StatusBadge status={r.status} /> <PriorityBadge priority={r.priority} />
            <span className="badge">{r.category.name}</span>
          </div>
        </div>
        <div className="row actions">
          {can('edit') && <button className="btn" onClick={() => setDialog('edit')}><Icon name="edit" size={15} /> Edit</button>}
          {can('assign') && <button className="btn" onClick={() => setDialog('assign')}><Icon name="userPlus" size={15} /> {r.assignee ? 'Reassign' : 'Assign'}</button>}
          {can('start') && <button className="btn btn-primary" onClick={() => setDialog('start')}><Icon name="play" size={15} /> Start work</button>}
          {can('resolve') && <button className="btn btn-success" onClick={() => setDialog('resolve')}><Icon name="check" size={15} strokeWidth={2.6} /> Resolve</button>}
          {can('feedback') && <button className="btn btn-gold" onClick={() => setDialog('feedback')}><Icon name="star" size={15} /> Record feedback</button>}
          {can('cancel') && <button className="btn btn-ghost danger" onClick={() => setDialog('cancel')}><Icon name="ban" size={15} /> Cancel</button>}
          <Link className="btn btn-ghost" to={`/requests/${r.id}/print`} target="_blank" title="Printable job sheet"><Icon name="printer" size={15} /> Job sheet</Link>
        </div>
      </header>
      <ErrorBanner error={dialog ? null : actionError} />

      <div className="card">
        <ol className={`stepper ${r.status === 'CANCELLED' ? 'cancelled' : ''}`}>
          <span className="stepper-fill" style={{ width: `${Math.max(0, step) * 25}%` }} />
          {FLOW.map((s, i) => (
            <li key={s} className={i < step ? 'done' : i === step ? 'current' : ''}>
              <span className="step-dot"><Icon name={i < step ? 'check' : FLOW_ICON[s]} size={17} strokeWidth={2.4} /></span>
              {label(s)}
            </li>
          ))}
        </ol>
        {r.status !== 'CANCELLED' && <SlaMeter sla={r.sla} />}
        {r.status === 'CANCELLED' && (
          <div className="cancel-banner"><Icon name="ban" /> Cancelled {fmtDateTime(r.cancelledAt)} — {r.cancelReason}</div>
        )}
      </div>

      <section className="grid-2">
        <div className="card">
          <h2>Details</h2>
          <p className="pre desc">{r.description}</p>
          <dl className="dl">
            <dt><Icon name="calendar" size={14} /> Appointment</dt>
            <dd className={late ? 'late' : ''}>{fmtDate(r.preferredDate)}{late && ' · overdue'}</dd>
            <dt><Icon name="user" size={14} /> Assigned to</dt>
            <dd>{r.assignee ? <span className="person"><Avatar name={r.assignee.name} size={26} />{r.assignee.name}</span> : <span className="muted">Unassigned</span>}</dd>
            <dt><Icon name="plus" size={14} /> Created</dt><dd>{fmtDateTime(r.createdAt)}<div className="muted small">by {r.createdBy.name}</div></dd>
            <dt><Icon name="clock" size={14} /> Last update</dt><dd>{fmtDateTime(r.updatedAt)}</dd>
            {r.feedback && (<><dt><Icon name="star" size={14} /> Customer rating</dt><dd>
              <Stars value={r.feedback.rating} size={16} />{r.feedback.comment && <div className="feedback-quote">“{r.feedback.comment}”</div>}
              <div className="muted small">Recorded by {r.feedback.recordedBy.name} · {fmtDateTime(r.feedback.recordedAt)}</div></dd></>)}
            {r.resolutionNote && (<><dt><Icon name="check" size={14} /> Resolution</dt><dd className="pre">{r.resolutionNote}<div className="muted small">{fmtDateTime(r.resolvedAt)}</div></dd></>)}
          </dl>
        </div>
        <div className="card">
          <h2>Customer</h2>
          <Link to={`/customers/${r.customer.id}`} className="person" style={{ marginBottom: 16, color: 'inherit' }}>
            <Avatar name={r.customer.name} size={44} />
            <span><strong style={{ fontSize: '1.05rem' }}>{r.customer.name}</strong><div className="muted small">View customer profile →</div></span>
          </Link>
          <dl className="dl">
            <dt><Icon name="mail" size={14} /> Email</dt><dd><a href={`mailto:${r.customer.email}`}>{r.customer.email}</a></dd>
            <dt><Icon name="phone" size={14} /> Phone</dt><dd><a href={`tel:${r.customer.phone.replace(/\s/g, '')}`}>{r.customer.phone}</a></dd>
            <dt><Icon name="mapPin" size={14} /> Service address</dt>
            <dd>
              <strong>{r.address.label}</strong>
              <div>{[r.address.line1, r.address.line2].filter(Boolean).join(', ')}</div>
              <div className="muted">{[r.address.city, r.address.state, r.address.postalCode, r.address.country].filter(Boolean).join(', ')}</div>
            </dd>
          </dl>
        </div>
      </section>

      <section className="card">
        <div className="card-head"><h2>Activity history</h2><span className="muted small">{r.history.length} events</span></div>
        {can('note') && (
          <form className="note-form" onSubmit={addNote}>
            <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Add a note to the history…" aria-label="Note" />
            <button className="btn btn-primary" disabled={!note.trim()}><Icon name="message" size={15} /> Add note</button>
          </form>
        )}
        <ActivityList items={r.history} />
      </section>

      {dialog === 'assign' && <AssignDialog r={r} onClose={() => setDialog(null)} run={run} error={actionError} />}
      {dialog === 'edit' && <EditDialog r={r} onClose={() => setDialog(null)} run={run} error={actionError} />}
      {dialog === 'feedback' && <FeedbackDialog r={r} onClose={() => setDialog(null)} run={run} error={actionError} />}
      {['start', 'resolve', 'cancel'].includes(dialog) && (
        <StatusDialog kind={dialog} r={r} onClose={() => setDialog(null)} run={run} error={actionError} isManager={isManager} />
      )}
    </>
  );
}

export function AssignDialog({ r, onClose, run, error }) {
  const staff = useLoad(() => api('/users', { query: { role: 'STAFF' } }), []);
  const [assigneeId, setAssigneeId] = useState('');
  const [note, setNote] = useState('');
  const submit = (e) => {
    e.preventDefault();
    const who = staff.data?.data.find((u) => u.id === Number(assigneeId))?.name;
    run(() => api(`/requests/${r.id}/assign`, { method: 'POST', body: { assigneeId: Number(assigneeId) || undefined, note } }), `Assigned to ${who}`);
  };
  return (
    <Modal title={r.assignee ? 'Reassign request' : 'Assign request'} icon="userPlus" onClose={onClose}>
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

export function FeedbackDialog({ r, onClose, run, error }) {
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const submit = (e) => {
    e.preventDefault();
    run(() => api(`/requests/${r.id}/feedback`, { method: 'POST', body: { rating: rating || undefined, comment } }), 'Feedback recorded — thank you!');
  };
  return (
    <Modal title="Customer feedback" icon="star" onClose={onClose}>
      <form onSubmit={submit} noValidate>
        <ErrorBanner error={error} />
        <p className="muted">How satisfied was <strong>{r.customer.name}</strong> with this job? Feedback can be recorded once.</p>
        <Field label="Rating" error={error?.fieldErrors?.rating} required>
          <Stars value={rating} onChange={setRating} size={30} />
        </Field>
        <Field label="Customer's comment (optional)" error={error?.fieldErrors?.comment}>
          <textarea rows={3} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="What did the customer say?" />
        </Field>
        <div className="form-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Close</button>
          <button className="btn btn-gold" disabled={!rating}><Icon name="star" size={15} /> Save feedback</button>
        </div>
      </form>
    </Modal>
  );
}

const STATUS_DIALOG = {
  start: { title: 'Start work', icon: 'play', toast: 'Work started — good luck!', status: 'IN_PROGRESS', noteLabel: 'Note (optional)', button: 'Start work', cls: 'btn-primary' },
  resolve: { title: 'Resolve request', icon: 'check', toast: 'Request resolved 🎉', status: 'RESOLVED', noteLabel: 'Resolution note', button: 'Mark resolved', cls: 'btn-success', required: true },
  cancel: { title: 'Cancel request', icon: 'ban', toast: 'Request cancelled', status: 'CANCELLED', noteLabel: 'Reason for cancelling', button: 'Cancel request', cls: 'btn-danger', required: true },
};

export function StatusDialog({ kind, r, onClose, run, error }) {
  const cfg = STATUS_DIALOG[kind];
  const [note, setNote] = useState('');
  const submit = (e) => {
    e.preventDefault();
    run(() => api(`/requests/${r.id}/status`, { method: 'POST', body: { status: cfg.status, note } }), cfg.toast);
  };
  return (
    <Modal title={cfg.title} icon={cfg.icon} onClose={onClose}>
      <form onSubmit={submit} noValidate>
        <ErrorBanner error={error} />
        <p>
          <span className="transition"><StatusBadge status={r.status} /><Icon name="arrowRight" size={14} /><StatusBadge status={cfg.status} /></span>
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
    run(() => api(`/requests/${r.id}`, { method: 'PATCH', body }), 'Changes saved');
  };
  return (
    <Modal title={`Edit ${r.reference}`} icon="edit" onClose={onClose}>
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
