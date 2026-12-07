import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth.jsx';
import { ErrorBanner, Field } from '../components/ui.jsx';

const DEMO = [
  ['Manager', 'manager@demo.test', 'Manager@123'],
  ['Staff', 'staff@demo.test', 'Staff@123'],
];

export default function Login() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ email: '', password: '' });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to="/" replace />;

  const submit = async (e) => {
    e.preventDefault();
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
      <form className="card login-card" onSubmit={submit} noValidate>
        <div className="brand brand-lg">
          <img src="/favicon.svg" alt="" width="32" height="32" /> Service Desk
        </div>
        <p className="muted">Sign in to manage customers and service requests.</p>
        <ErrorBanner error={error && !error.details ? error : null} />
        <Field label="Email" error={fe.email}>
          <input type="email" autoComplete="username" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} autoFocus />
        </Field>
        <Field label="Password" error={fe.password}>
          <input type="password" autoComplete="current-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
        </Field>
        <button className="btn btn-primary btn-block" disabled={busy}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
        <div className="demo-logins">
          <span className="muted">Demo accounts:</span>
          {DEMO.map(([role, email, password]) => (
            <button type="button" key={email} className="btn btn-ghost" onClick={() => setForm({ email, password })}>
              Fill {role}
            </button>
          ))}
        </div>
      </form>
    </div>
  );
}
