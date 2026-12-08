import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api.js';
import Icon from './Icon.jsx';
import { StatusBadge } from './ui.jsx';

const PAGES = [
  { label: 'Dashboard', to: '/', icon: 'dashboard' },
  { label: 'Service requests', to: '/requests', icon: 'requests' },
  { label: 'New service request', to: '/requests/new', icon: 'plus' },
  { label: 'Workflow board', to: '/board', icon: 'board' },
  { label: 'Appointment calendar', to: '/calendar', icon: 'calendar' },
  { label: 'Performance analytics', to: '/analytics', icon: 'chart' },
  { label: 'Customers', to: '/customers', icon: 'customers' },
  { label: 'New customer', to: '/customers/new', icon: 'userPlus' },
  { label: 'Activity history', to: '/activity', icon: 'activity' },
  { label: 'Unassigned requests', to: '/requests?status=OPEN', icon: 'inbox' },
  { label: 'Urgent requests', to: '/requests?priority=URGENT', icon: 'zap' },
];

/** Ctrl/⌘ + K: jump to any page, customer or request. */
export default function CommandPalette({ open, onClose, onToggleTheme }) {
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [found, setFound] = useState({ customers: [], requests: [] });
  const [active, setActive] = useState(0);
  const input = useRef(null);

  useEffect(() => {
    if (open) {
      setQ('');
      setActive(0);
      setTimeout(() => input.current?.focus(), 10);
    }
  }, [open]);

  useEffect(() => {
    if (!open || q.trim().length < 2) return setFound({ customers: [], requests: [] });
    const t = setTimeout(async () => {
      const [c, r] = await Promise.all([
        api('/customers', { query: { search: q, pageSize: 4 } }).catch(() => ({ data: [] })),
        api('/requests', { query: { search: q, pageSize: 5 } }).catch(() => ({ data: [] })),
      ]);
      setFound({ customers: c.data, requests: r.data });
      setActive(0);
    }, 180);
    return () => clearTimeout(t);
  }, [q, open]);

  const items = useMemo(() => {
    const term = q.trim().toLowerCase();
    const pages = PAGES.filter((p) => !term || p.label.toLowerCase().includes(term)).map((p) => ({ ...p, group: 'Go to' }));
    const actions = !term || 'toggle theme dark light'.includes(term)
      ? [{ label: 'Toggle light / dark theme', icon: 'moon', group: 'Actions', run: onToggleTheme }]
      : [];
    return [
      ...found.requests.map((r) => ({ label: `${r.reference} · ${r.title}`, sub: r.customer.name, to: `/requests/${r.id}`, icon: 'requests', group: 'Requests', status: r.status })),
      ...found.customers.map((c) => ({ label: c.name, sub: c.email, to: `/customers/${c.id}`, icon: 'user', group: 'Customers' })),
      ...pages,
      ...actions,
    ];
  }, [q, found, onToggleTheme]);

  if (!open) return null;

  const choose = (item) => {
    onClose();
    if (item.run) item.run();
    else navigate(item.to);
  };
  const onKey = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(items.length - 1, a + 1)); }
    if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
    if (e.key === 'Enter' && items[active]) choose(items[active]);
    if (e.key === 'Escape') onClose();
  };

  let lastGroup = null;
  return (
    <div className="palette-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="palette" role="dialog" aria-label="Command palette">
        <div className="palette-input">
          <Icon name="search" />
          <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKey} placeholder="Search requests, customers, pages…" aria-label="Search" />
          <kbd>Esc</kbd>
        </div>
        <ul className="palette-list">
          {items.length === 0 && <li className="palette-empty">Nothing matches “{q}”.</li>}
          {items.map((item, i) => {
            const header = item.group !== lastGroup ? item.group : null;
            lastGroup = item.group;
            return (
              <li key={`${item.group}-${item.label}`}>
                {header && <div className="palette-group">{header}</div>}
                <button className={`palette-item ${i === active ? 'active' : ''}`} onMouseEnter={() => setActive(i)} onClick={() => choose(item)}>
                  <span className="palette-icon"><Icon name={item.icon} size={16} /></span>
                  <span className="palette-text">
                    <span>{item.label}</span>
                    {item.sub && <span className="muted small">{item.sub}</span>}
                  </span>
                  {item.status && <StatusBadge status={item.status} />}
                  <Icon name="arrowRight" size={14} className="palette-go" />
                </button>
              </li>
            );
          })}
        </ul>
        <div className="palette-foot muted small">
          <span><kbd>↑</kbd><kbd>↓</kbd> navigate</span>
          <span><kbd>↵</kbd> open</span>
        </div>
      </div>
    </div>
  );
}
