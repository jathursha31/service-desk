import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { fmtDate, label, todayIso, useLoad } from '../lib/hooks.js';
import { Avatar, ErrorBanner, PriorityBadge, Skeleton } from '../components/ui.jsx';
import { useToast } from '../components/Toast.jsx';
import Icon from '../components/Icon.jsx';
import { SlaBadge } from '../components/Sla.jsx';
import { STATUS_COLOR } from './Dashboard.jsx';
import { AssignDialog, StatusDialog, celebrate } from './RequestDetail.jsx';

const COLUMNS = ['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'RESOLVED', 'CANCELLED'];
// Which allowedActions entry (from the API) lets a card move into each column.
const ACTION_FOR = { ASSIGNED: 'assign', IN_PROGRESS: 'start', RESOLVED: 'resolve', CANCELLED: 'cancel' };
const PRIO_RANK = { URGENT: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };

const canDrop = (card, to) => card && ACTION_FOR[to] && card.allowedActions.includes(ACTION_FOR[to]);

export default function Board() {
  const { isManager } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const board = useLoad(() => api('/requests', { query: { pageSize: 100, sort: '-priority' } }), []);
  const [dragging, setDragging] = useState(null);
  const [over, setOver] = useState(null);
  const [dialog, setDialog] = useState(null); // { kind, card }
  const [error, setError] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [flash, setFlash] = useState(null);

  if (board.loading && !board.data) return <Skeleton rows={8} />;
  const cards = board.data?.data || [];
  const today = todayIso();

  const replace = (updated) => {
    board.setData({ ...board.data, data: cards.map((c) => (c.id === updated.id ? updated : c)) });
    setFlash(updated.id);
    setTimeout(() => setFlash(null), 1200);
  };

  // Shared by the dialogs: run the API call, update the card, celebrate a resolution.
  const run = async (fn, success) => {
    setError(null);
    try {
      const updated = await fn();
      replace(updated);
      setDialog(null);
      if (success) toast(success);
      if (updated.status === 'RESOLVED') celebrate();
      return true;
    } catch (err) {
      setError(err);
      if (err.status === 409) board.reload();
      return false;
    }
  };

  const drop = async (to, droppedId) => {
    const card = cards.find((c) => c.id === (droppedId || dragging));
    setDragging(null);
    setOver(null);
    if (!card || card.status === to) return;
    if (!canDrop(card, to)) {
      toast(
        ['RESOLVED', 'CANCELLED'].includes(card.status)
          ? `${card.reference} is ${label(card.status).toLowerCase()} — that is final`
          : to === 'OPEN'
            ? 'Requests cannot go back to Open'
            : `You can't move ${card.reference} from ${label(card.status)} to ${label(to)}`,
        'error'
      );
      return;
    }
    setError(null);
    if (to === 'ASSIGNED') return setDialog({ kind: 'assign', card });
    if (to === 'RESOLVED') return setDialog({ kind: 'resolve', card });
    if (to === 'CANCELLED') return setDialog({ kind: 'cancel', card });
    // Starting work needs no extra input.
    setBusyId(card.id);
    try {
      replace(await api(`/requests/${card.id}/status`, { method: 'POST', body: { status: 'IN_PROGRESS' } }));
      toast(`${card.reference} — work started`);
    } catch (err) {
      toast(err.message, 'error');
      if (err.status === 409) board.reload();
    } finally {
      setBusyId(null);
    }
  };

  const dragCard = cards.find((c) => c.id === dragging);

  return (
    <>
      <header className="page-head">
        <div>
          <div className="eyebrow"><Icon name="board" size={14} /> Board</div>
          <h1>Workflow board</h1>
          <p className="muted">
            Drag a card to move it through the workflow.{' '}
            {isManager ? 'Drop on Assigned to dispatch, or Cancelled to close it.' : 'You can start and resolve the requests assigned to you.'}
          </p>
        </div>
        <div className="row">
          <Link className="btn" to="/requests"><Icon name="requests" size={15} /> List view</Link>
          <Link className="btn btn-primary" to="/requests/new"><Icon name="plus" size={16} strokeWidth={2.5} /> New request</Link>
        </div>
      </header>
      <ErrorBanner error={board.error} />

      <div className={`kanban ${dragging ? 'is-dragging' : ''}`}>
        {COLUMNS.map((col) => {
          const list = cards
            .filter((c) => c.status === col)
            .sort((a, b) => PRIO_RANK[a.priority] - PRIO_RANK[b.priority] || a.preferredDate.localeCompare(b.preferredDate));
          const allowed = dragCard && dragCard.status !== col && canDrop(dragCard, col);
          return (
            <section
              key={col}
              className={`kcol ${allowed ? 'can-drop' : ''} ${dragCard && !allowed && dragCard.status !== col ? 'no-drop' : ''} ${over === col ? 'over' : ''}`}
              style={{ '--col': STATUS_COLOR[col] }}
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = allowed ? 'move' : 'none';
                if (over !== col) setOver(col);
              }}
              onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget) && setOver(null)}
              onDrop={(e) => {
                e.preventDefault();
                drop(col, Number(e.dataTransfer.getData('text/plain')) || null);
              }}
              aria-label={`${label(col)} column`}
            >
              <header className="kcol-head">
                <span className="dot" />
                <strong>{label(col)}</strong>
                <span className="kcount">{list.length}</span>
              </header>
              <div className="kcol-body">
                {list.map((c, i) => {
                  const late = c.preferredDate < today && !['RESOLVED', 'CANCELLED'].includes(c.status);
                  const movable = COLUMNS.some((to) => to !== c.status && canDrop(c, to));
                  return (
                    <article
                      key={c.id}
                      className={`kcard kprio-${c.priority} ${dragging === c.id ? 'dragging' : ''} ${flash === c.id ? 'flash' : ''} ${busyId === c.id ? 'busy' : ''}`}
                      style={{ animationDelay: `${i * 40}ms` }}
                      draggable={movable}
                      onDragStart={(e) => {
                        e.dataTransfer.effectAllowed = 'move';
                        e.dataTransfer.setData('text/plain', String(c.id));
                        setDragging(c.id);
                      }}
                      onDragEnd={() => {
                        setDragging(null);
                        setOver(null);
                      }}
                      onClick={() => navigate(`/requests/${c.id}`)}
                      title={movable ? 'Drag to change status · click to open' : 'Click to open'}
                    >
                      <div className="kcard-top">
                        <span className="ref">{c.reference}</span>
                        <PriorityBadge priority={c.priority} />
                      </div>
                      <div className="kcard-title">{c.title}</div>
                      <div className="muted small">{c.customer.name} · {c.address.city}</div>
                      {!['RESOLVED', 'CANCELLED'].includes(c.status) && <div className="kcard-sla"><SlaBadge sla={c.sla} hideOnTrack /></div>}
                      <div className="kcard-foot">
                        <span className={`small ${late ? 'late' : 'muted'}`}><Icon name={late ? 'clock' : 'calendar'} size={12} /> {fmtDate(c.preferredDate)}</span>
                        {c.assignee ? <Avatar name={c.assignee.name} size={24} /> : <span className="kunassigned" title="Unassigned" aria-label="Unassigned"><Icon name="userPlus" size={12} /></span>}
                      </div>
                      {movable && <Icon name="grip" size={14} className="kgrip" />}
                    </article>
                  );
                })}
                {list.length === 0 && <div className="kempty">{allowed ? 'Drop here' : 'Nothing here'}</div>}
              </div>
            </section>
          );
        })}
      </div>

      {dialog?.kind === 'assign' && <AssignDialog r={dialog.card} onClose={() => setDialog(null)} run={run} error={error} />}
      {['resolve', 'cancel'].includes(dialog?.kind) && (
        <StatusDialog kind={dialog.kind} r={dialog.card} onClose={() => setDialog(null)} run={run} error={error} />
      )}
    </>
  );
}
