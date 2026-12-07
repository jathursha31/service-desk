import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../lib/auth.jsx';

const NAV = [
  ['/', 'Dashboard'],
  ['/requests', 'Requests'],
  ['/customers', 'Customers'],
  ['/activity', 'Activity'],
];

export default function Layout() {
  const { user, logout } = useAuth();
  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <img src="/favicon.svg" alt="" width="26" height="26" /> Service Desk
        </div>
        <nav>
          {NAV.map(([to, text]) => (
            <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => (isActive ? 'active' : '')}>
              {text}
            </NavLink>
          ))}
        </nav>
        <div className="me">
          <div className="me-name">{user.name}</div>
          <div className="me-role">{user.role === 'MANAGER' ? 'Manager' : 'Staff'}</div>
          <button className="btn btn-ghost" onClick={logout}>
            Log out
          </button>
        </div>
      </aside>
      <main className="content">
        <Outlet />
      </main>
    </div>
  );
}
