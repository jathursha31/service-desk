import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../lib/auth.jsx';
import { useTheme } from '../lib/theme.js';
import Icon from './Icon.jsx';
import { Avatar } from './ui.jsx';
import CommandPalette from './CommandPalette.jsx';
import Notifications from './Notifications.jsx';

const NAV = [
  ['/', 'Dashboard', 'dashboard'],
  ['/requests', 'Requests', 'requests'],
  ['/board', 'Board', 'board'],
  ['/calendar', 'Calendar', 'calendar'],
  ['/customers', 'Customers', 'customers'],
  ['/analytics', 'Analytics', 'chart'],
  ['/activity', 'Activity', 'activity'],
];

/**
 * Brand mark: a support headset (the service desk) around a check (the job done) —
 * "from first call to fixed". Emerald tile, brass ear cups.
 */
export function Logo({ size = 30, animate = true }) {
  const uid = useId().replace(/:/g, '');
  const bg = `lbg${uid}`, gold = `lgo${uid}`, shine = `lsh${uid}`;
  return (
    <span className={`logo${animate ? ' logo-anim' : ''}`} style={{ width: size, height: size }}>
      <svg viewBox="0 0 32 32" width={size} height={size} aria-hidden="true">
        <defs>
          <linearGradient id={bg} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#1f7a5a" /><stop offset="1" stopColor="#0d3f30" /></linearGradient>
          <linearGradient id={gold} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#e6c77a" /><stop offset="1" stopColor="#b8893a" /></linearGradient>
          <linearGradient id={shine} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" stopOpacity=".22" /><stop offset=".5" stopColor="#fff" stopOpacity="0" /></linearGradient>
        </defs>
        <rect width="32" height="32" rx="9" fill={`url(#${bg})`} />
        <rect width="32" height="32" rx="9" fill={`url(#${shine})`} />
        <path className="logo-band" d="M8 18.5v-2.5a8 8 0 0 1 16 0v2.5" fill="none" stroke="#f4efe3" strokeWidth="2.2" strokeLinecap="round" />
        <rect className="logo-cup" x="5.6" y="16.4" width="4.6" height="7" rx="2.1" fill={`url(#${gold})`} />
        <rect className="logo-cup" x="21.8" y="16.4" width="4.6" height="7" rx="2.1" fill={`url(#${gold})`} />
        <path className="logo-check" d="M12.6 18.2l2.5 2.5 4.6-5" fill="none" stroke="#f4efe3" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  );
}

const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
};

export default function Layout() {
  const { user, logout } = useAuth();
  const { theme, toggle } = useTheme();
  const location = useLocation();
  const [palette, setPalette] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const navRef = useRef(null);
  const [pill, setPill] = useState(null);

  // Sliding highlight behind the active nav link
  useLayoutEffect(() => {
    const el = navRef.current?.querySelector('a.active');
    setPill(el ? { top: el.offsetTop, height: el.offsetHeight } : null);
  }, [location.pathname]);

  useEffect(() => setDrawer(false), [location.pathname]);

  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPalette((p) => !p);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const closePalette = useCallback(() => setPalette(false), []);
  const isMac = /Mac|iPhone|iPad/.test(navigator.platform);

  return (
    <div className={`shell ${drawer ? 'drawer-open' : ''}`}>
      <div className="aurora" aria-hidden="true"><span /><span /><span /></div>

      <aside className="sidebar">
        <Link to="/" className="brand">
          <Logo /> <span>Service<b>Desk</b></span>
        </Link>
        <nav ref={navRef}>
          {pill && <span className="nav-pill" style={{ transform: `translateY(${pill.top}px)`, height: pill.height }} />}
          {NAV.map(([to, text, icon]) => (
            <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => (isActive ? 'active' : '')}>
              <Icon name={icon} size={18} /> {text}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-card">
          <Icon name="sparkles" size={18} />
          <div>
            <strong>Quick search</strong>
            <span>Press <kbd>{isMac ? '⌘' : 'Ctrl'}</kbd> <kbd>K</kbd> anywhere</span>
          </div>
        </div>
        <div className="me">
          <Avatar name={user.name} size={36} />
          <div className="me-text">
            <div className="me-name">{user.name}</div>
            <div className={`role-tag ${user.role === 'MANAGER' ? 'is-manager' : ''}`}>
              <Icon name={user.role === 'MANAGER' ? 'shield' : 'user'} size={11} />
              {user.role === 'MANAGER' ? 'Manager' : 'Staff'}
            </div>
          </div>
          <button className="btn-close" onClick={logout} title="Log out" aria-label="Log out">
            <Icon name="logout" size={18} />
          </button>
        </div>
      </aside>
      <div className="drawer-scrim" onClick={() => setDrawer(false)} />

      <div className="main">
        <header className="topbar">
          <button className="btn-close menu-btn" onClick={() => setDrawer(true)} aria-label="Open menu"><Icon name="menu" /></button>
          <div className="topbar-greet">
            <span className="muted small">{greeting()},</span>
            <strong>{user.name.split(' ')[0]}</strong>
          </div>
          <button className="search-trigger" onClick={() => setPalette(true)}>
            <Icon name="search" size={16} />
            <span>Search anything…</span>
            <kbd>{isMac ? '⌘' : 'Ctrl'} K</kbd>
          </button>
          <Notifications />
          <button className="btn-close theme-btn" onClick={toggle} aria-label="Toggle theme" title="Toggle theme">
            <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
          </button>
          <Link to="/requests/new" className="btn btn-primary topbar-new">
            <Icon name="plus" size={16} strokeWidth={2.5} /> <span>New request</span>
          </Link>
        </header>

        <main className="content">
          <div className="page-enter" key={location.pathname}>
            <Outlet />
          </div>
        </main>
      </div>

      <CommandPalette open={palette} onClose={closePalette} onToggleTheme={toggle} />
    </div>
  );
}
