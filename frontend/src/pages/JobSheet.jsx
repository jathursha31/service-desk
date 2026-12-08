import { useEffect } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { fmtDate, fmtDateTime, label, useLoad } from '../lib/hooks.js';
import { ErrorBanner, Skeleton } from '../components/ui.jsx';
import { fmtDuration } from '../components/Sla.jsx';
import { Logo } from '../components/Layout.jsx';
import Icon from '../components/Icon.jsx';

const CHECKLIST = [
  'Called the customer before the visit',
  'Confirmed the fault on site',
  'Work area left clean and safe',
  'Explained the work done to the customer',
  'Photos / readings recorded where relevant',
];

/** A4 job sheet for the technician: customer, site, fault, checklist and sign-off. */
export default function JobSheet() {
  const { id } = useParams();
  const { user, loading: authLoading } = useAuth();
  const req = useLoad(() => (user ? api(`/requests/${id}`) : Promise.resolve(null)), [id, user?.id]);

  useEffect(() => {
    if (req.data) document.title = `${req.data.reference} job sheet`;
    return () => { document.title = 'Service Desk'; };
  }, [req.data]);

  if (authLoading) return null;
  if (!user) return <Navigate to="/login" replace />;
  if (req.error) return <div className="sheet-wrap"><ErrorBanner error={req.error} /><Link to="/requests">Back to requests</Link></div>;
  if (!req.data) return <div className="sheet-wrap"><Skeleton rows={8} /></div>;
  const r = req.data;
  const a = r.address;

  return (
    <div className="sheet-wrap">
      <div className="sheet-tools no-print">
        <Link to={`/requests/${r.id}`} className="btn btn-ghost"><Icon name="chevronLeft" size={15} /> Back to {r.reference}</Link>
        <button className="btn btn-primary" onClick={() => window.print()}><Icon name="printer" size={15} /> Print / save as PDF</button>
      </div>

      <article className="sheet">
        <header className="sheet-head">
          <div className="sheet-brand"><Logo size={34} animate={false} /><div><strong>ServiceDesk</strong><span>Field job sheet</span></div></div>
          <div className="sheet-ref">
            <span>Reference</span>
            <strong>{r.reference}</strong>
            <span>Printed {fmtDateTime(new Date().toISOString())}</span>
          </div>
        </header>

        <h1 className="sheet-title">{r.title}</h1>
        <div className="sheet-tags">
          <span>Status: <b>{label(r.status)}</b></span>
          <span>Priority: <b>{label(r.priority)}</b></span>
          <span>Category: <b>{r.category.name}</b></span>
          {r.sla && <span>Resolution target: <b>{r.sla.targetHours}h</b> (due {fmtDateTime(r.sla.dueAt)})</span>}
        </div>

        <div className="sheet-grid">
          <section>
            <h2>Customer</h2>
            <p><b>{r.customer.name}</b><br />{r.customer.phone}<br />{r.customer.email}</p>
          </section>
          <section>
            <h2>Service address</h2>
            <p><b>{a.label}</b><br />{[a.line1, a.line2].filter(Boolean).join(', ')}<br />{[a.city, a.state, a.postalCode, a.country].filter(Boolean).join(', ')}</p>
          </section>
          <section>
            <h2>Appointment</h2>
            <p><b>{fmtDate(r.preferredDate)}</b><br />Arrival time: ____________<br />Departure time: __________</p>
          </section>
          <section>
            <h2>Technician</h2>
            <p><b>{r.assignee?.name || 'Not yet assigned'}</b><br />{r.assignee?.email || ''}<br />Logged by {r.createdBy.name}, {fmtDate(r.createdAt)}</p>
          </section>
        </div>

        <section className="sheet-block">
          <h2>Reported problem</h2>
          <p className="pre">{r.description}</p>
        </section>

        {r.resolutionNote ? (
          <section className="sheet-block">
            <h2>Work carried out</h2>
            <p className="pre">{r.resolutionNote}</p>
            <p className="sheet-small">Resolved {fmtDateTime(r.resolvedAt)}{r.sla?.elapsedHours != null && ` · ${fmtDuration(r.sla.elapsedHours)} after logging (${r.sla.state === 'MET' ? 'within' : 'outside'} target)`}</p>
          </section>
        ) : (
          <section className="sheet-block">
            <h2>Work carried out</h2>
            <div className="lines">{Array.from({ length: 5 }, (_, i) => <span key={i} />)}</div>
          </section>
        )}

        <div className="sheet-grid two">
          <section className="sheet-block">
            <h2>Checklist</h2>
            <ul className="checklist">{CHECKLIST.map((c) => <li key={c}><span className="box" />{c}</li>)}</ul>
          </section>
          <section className="sheet-block">
            <h2>Parts &amp; materials</h2>
            <table className="parts"><thead><tr><th>Item</th><th>Qty</th></tr></thead>
              <tbody>{Array.from({ length: 4 }, (_, i) => <tr key={i}><td /><td /></tr>)}</tbody></table>
          </section>
        </div>

        <section className="sheet-block">
          <h2>Customer satisfaction</h2>
          {r.feedback ? (
            <p>Rated <b>{r.feedback.rating}/5</b>{r.feedback.comment && <> — “{r.feedback.comment}”</>}</p>
          ) : (
            <p className="sheet-rating">Very poor &nbsp;☐ 1 &nbsp; ☐ 2 &nbsp; ☐ 3 &nbsp; ☐ 4 &nbsp; ☐ 5&nbsp; Excellent</p>
          )}
        </section>

        <div className="signs">
          <div><span />Technician signature &amp; date</div>
          <div><span />Customer signature &amp; date</div>
        </div>

        <footer className="sheet-foot">
          {r.reference} · {r.customer.name} · generated from ServiceDesk. The live history of this job is kept in the system.
        </footer>
      </article>
    </div>
  );
}
