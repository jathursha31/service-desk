import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth.jsx';
import { useTheme } from '../lib/theme.js';
import { Avatar, ErrorBanner, Field } from '../components/ui.jsx';
import Icon from '../components/Icon.jsx';
import { Logo } from '../components/Layout.jsx';

const DEMO = [
  { role: 'Manager', name: 'Maya Fernando', email: 'manager@demo.test', password: 'Manager@123' },
  { role: 'Staff', name: 'Nimal Silva', email: 'staff@demo.test', password: 'Staff@123' },
];

export default function Login() {
  const { user, login } = useAuth();
  const { theme, toggle } = useTheme();
  const navigate = useNavigate();
  const [form, setForm] = useState({ email: '', password: '' });
  const [show, setShow] = useState(false);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to="/" replace />;

  const submit = async (e) => {
    e?.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(form.email, form.password);
      navigate('/');
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const fe = error?.fieldErrors || {};
  return (
    <div className="login-page">
      <section className="login-art">
        <div className="brand"><Logo size={34} /> <span>Service<b>Desk</b></span></div>
        <div className="login-copy">
          <h1>Every request, from first call to “fixed”.</h1>
          <p>Register customers, dispatch the right technician and follow each job live — with a full audit trail of who did what, and when.</p>
        </div>
        <div className="float-stack" aria-hidden="true">
          <div className="float-card">
            <span className="fc-icon" style={{ background: '#2f7ea1' }}><Icon name="inbox" /></span>
            <div><strong>SR-00019 · Fridge alarm</strong><span>New request · Urgent</span></div>
          </div>
          <div className="float-card">
            <span className="fc-icon" style={{ background: '#b8893a' }}><Icon name="userPlus" /></span>
            <div><strong>Assigned to Nimal Silva</strong><span>by Maya Fernando · just now</span></div>
          </div>
          <div className="float-card">
            <span className="fc-icon" style={{ background: '#1f8a5b' }}><Icon name="check" strokeWidth={3} /></span>
            <div><strong>Resolved in 2h 14m</strong><span>Replaced door sensor</span></div>
          </div>
        </div>
        <div className="login-foot">
          <span><Icon name="shield" size={14} /> Role-based access</span>
          <span><Icon name="activity" size={14} /> Full activity history</span>
          <span><Icon name="zap" size={14} /> Live dashboard</span>
        </div>
      </section>

      <section className="login-form-wrap">
        <button className="btn-close theme-btn login-theme" onClick={toggle} aria-label="Toggle theme">
          <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
        </button>
        <form className="login-card" onSubmit={submit} noValidate>
          <h2>Welcome back</h2>
          <p className="muted">Sign in to your workspace.</p>
          <ErrorBanner error={error && !error.details ? error : null} />
          <Field label="Email" error={fe.email}>
            <input type="email" autoComplete="username" placeholder="you@company.com" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} autoFocus />
          </Field>
          <Field label="Password" error={fe.password}>
            <div className="pw-wrap">
              <input type={show ? 'text' : 'password'} autoComplete="current-password" placeholder="••••••••" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
              <button type="button" onClick={() => setShow(!show)}>{show ? 'Hide' : 'Show'}</button>
            </div>
          </Field>
          <button className="btn btn-primary btn-block" disabled={busy}>
            {busy ? <span className="spinner" /> : <>Sign in <Icon name="arrowRight" size={16} /></>}
          </button>

          <div className="demo-logins">
            <span className="muted">Demo accounts — click to fill</span>
            <div className="demo-grid">
              {DEMO.map((d) => (
                <button type="button" key={d.email} className="demo-btn" onClick={() => setForm({ email: d.email, password: d.password })}>
                  <Avatar name={d.name} size={32} />
                  <div><strong>{d.role}</strong><span>{d.email}</span></div>
                </button>
              ))}
            </div>
          </div>
        </form>
      </section>
    </div>
  );
}
