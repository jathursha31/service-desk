import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { fmtDateTime } from '../lib/hooks.js';
import { Avatar } from './ui.jsx';
import Icon from './Icon.jsx';

const POLL_MS = 20000;

const ago = (iso) => {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
};

/**
 * Bell with an unread count. Polls the (server-scoped) activity feed, so staff only
 * hear about requests they can see. "Read" is remembered per user in this browser.
 */
export default function Notifications() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const key = `sd_seen_${user.id}`;
  const [items, setItems] = useState([]);
  const [seen, setSeen] = useState(() => Number(localStorage.getItem(key) || 0));
  const [open, setOpen] = useState(false);
  const [ring, setRing] = useState(false);
  const boxRef = useRef(null);
  const lastTop = useRef(0);

  const load = useCallback(async () => {
    try {
      const res = await api('/activity', { query: { pageSize: 15 } });
      const others = res.data.filter((a) => a.actor.id !== user.id);
      if (others[0] && lastTop.current && others[0].id > lastTop.current) {
        setRing(true);
        setTimeout(() => setRing(false), 1200);
      }
      lastTop.current = others[0]?.id || lastTop.current;
      setItems(others);
    } catch {
      /* the bell is best-effort; errors surface elsewhere */
    }
  }, [user.id]);

  useEffect(() => {
    load();
    const t = setInterval(() => document.visibilityState === 'visible' && load(), POLL_MS);
    return () => clearInterval(t);
  }, [load]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e) => !boxRef.current?.contains(e.target) && setOpen(false);
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const unread = items.filter((a) => a.id > seen).length;
  const markAll = () => {
    const top = Math.max(seen, ...items.map((a) => a.id));
    localStorage.setItem(key, String(top));
    setSeen(top);
  };
  const go = (a) => {
    setOpen(false);
    navigate(a.entityType === 'REQUEST' ? `/requests/${a.entityId}` : `/customers/${a.entityId}`);
  };

  return (
    <div className="notif" ref={boxRef}>
      <button
        className={`btn-close notif-btn ${ring ? 'ring' : ''}`}
        onClick={() => setOpen((o) => !o)}
        aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`}
        aria-expanded={open}
        title="Notifications"
      >
        <Icon name="bell" />
        {unread > 0 && <span className="notif-count">{unread > 9 ? '9+' : unread}</span>}
      </button>
      {open && (
        <div className="notif-panel" role="dialog" aria-label="Notifications">
          <div className="notif-head">
            <strong>Notifications</strong>
            {unread > 0 ? <button className="link-btn" onClick={markAll}>Mark all as read</button> : <span className="muted small">All caught up</span>}
          </div>
          <ul className="notif-list">
            {items.length === 0 && <li className="muted notif-empty">Nothing new from your team yet.</li>}
            {items.map((a) => (
              <li key={a.id}>
                <button className={`notif-item ${a.id > seen ? 'unread' : ''}`} onClick={() => go(a)}>
                  <Avatar name={a.actor.name} size={32} />
                  <span className="notif-text">
                    <span><strong>{a.actor.name}</strong> {a.message}</span>
                    <span className="muted small" title={fmtDateTime(a.createdAt)}>
                      {a.entityLabel && <span className="ref">{a.entityLabel}</span>} · {ago(a.createdAt)}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
