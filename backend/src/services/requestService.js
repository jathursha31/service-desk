import { db, transaction, nowIso } from '../db/index.js';
import { badRequest, conflict, forbidden, notFound, unprocessable } from '../utils/errors.js';
import {
  ROLES,
  allowedActions,
  canPerform,
  canTransition,
  canView,
  canRecordFeedback,
  canWork,
  isFinal,
} from '../domain/workflow.js';
import { slaFor } from '../domain/sla.js';
import * as activity from './activityService.js';

const SELECT = `
  SELECT r.*,
         c.name AS customer_name, c.email AS customer_email, c.phone AS customer_phone,
         cat.name AS category_name,
         a.label AS address_label, a.line1 AS address_line1, a.line2 AS address_line2, a.city AS address_city,
         a.state AS address_state, a.postal_code AS address_postal_code, a.country AS address_country,
         au.name AS assignee_name, au.email AS assignee_email,
         cu.name AS creator_name,
         rb.name AS rater_name
  FROM service_requests r
  JOIN customers c ON c.id = r.customer_id
  JOIN categories cat ON cat.id = r.category_id
  JOIN customer_addresses a ON a.id = r.address_id
  LEFT JOIN users au ON au.id = r.assigned_to
  JOIN users cu ON cu.id = r.created_by
  LEFT JOIN users rb ON rb.id = r.rated_by
`;

function toDto(r, user) {
  return {
    id: r.id,
    reference: r.reference,
    title: r.title,
    description: r.description,
    priority: r.priority,
    status: r.status,
    preferredDate: r.preferred_date,
    customer: { id: r.customer_id, name: r.customer_name, email: r.customer_email, phone: r.customer_phone },
    category: { id: r.category_id, name: r.category_name },
    address: {
      id: r.address_id,
      label: r.address_label,
      line1: r.address_line1,
      line2: r.address_line2,
      city: r.address_city,
      state: r.address_state,
      postalCode: r.address_postal_code,
      country: r.address_country,
    },
    assignee: r.assigned_to ? { id: r.assigned_to, name: r.assignee_name, email: r.assignee_email } : null,
    createdBy: { id: r.created_by, name: r.creator_name },
    resolutionNote: r.resolution_note,
    cancelReason: r.cancel_reason,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    resolvedAt: r.resolved_at,
    cancelledAt: r.cancelled_at,
    sla: slaFor({ priority: r.priority, status: r.status, createdAt: r.created_at, resolvedAt: r.resolved_at }),
    feedback: r.satisfaction_rating
      ? { rating: r.satisfaction_rating, comment: r.satisfaction_comment, recordedAt: r.rated_at, recordedBy: { id: r.rated_by, name: r.rater_name } }
      : null,
    allowedActions: user ? allowedActions(user, r) : undefined,
  };
}

function loadRow(id) {
  const row = db.prepare(`${SELECT} WHERE r.id = ?`).get(id);
  if (!row) throw notFound('Service request');
  return row;
}

/** Loads a request the user is allowed to see (404 if missing, 403 if not theirs). */
function loadVisible(id, user) {
  const row = loadRow(id);
  if (!canView(user, row)) throw forbidden('You can only access service requests assigned to you');
  return row;
}

export function getById(id, user) {
  const row = loadVisible(id, user);
  return { ...toDto(row, user), history: activity.forEntity('REQUEST', id) };
}

const SORTS = {
  createdAt: 'r.created_at ASC',
  '-createdAt': 'r.created_at DESC',
  preferredDate: 'r.preferred_date ASC',
  '-preferredDate': 'r.preferred_date DESC',
  priority: "CASE r.priority WHEN 'LOW' THEN 1 WHEN 'MEDIUM' THEN 2 WHEN 'HIGH' THEN 3 ELSE 4 END ASC",
  '-priority': "CASE r.priority WHEN 'LOW' THEN 1 WHEN 'MEDIUM' THEN 2 WHEN 'HIGH' THEN 3 ELSE 4 END DESC",
};

/** Restricts a query to what the user may see. Shared with the dashboard. */
export function scopeFor(user, alias = 'r') {
  if (user.role === ROLES.MANAGER) return { sql: '1 = 1', params: [] };
  return { sql: `(${alias}.assigned_to = ? OR ${alias}.created_by = ?)`, params: [user.id, user.id] };
}

export function list(user, q) {
  const scope = scopeFor(user);
  const where = [scope.sql];
  const params = [...scope.params];
  const inList = (col, values) => {
    where.push(`${col} IN (${values.map(() => '?').join(',')})`);
    params.push(...values);
  };
  if (q.status.length) inList('r.status', q.status);
  if (q.priority.length) inList('r.priority', q.priority);
  if (q.assignedTo === 'me') {
    where.push('r.assigned_to = ?');
    params.push(user.id);
  } else if (q.assignedTo === 'unassigned') {
    where.push('r.assigned_to IS NULL');
  } else if (q.assignedTo) {
    where.push('r.assigned_to = ?');
    params.push(q.assignedTo);
  }
  if (q.customerId) {
    where.push('r.customer_id = ?');
    params.push(q.customerId);
  }
  if (q.categoryId) {
    where.push('r.category_id = ?');
    params.push(q.categoryId);
  }
  if (q.dateFrom) {
    where.push('r.preferred_date >= ?');
    params.push(q.dateFrom);
  }
  if (q.dateTo) {
    where.push('r.preferred_date <= ?');
    params.push(q.dateTo);
  }
  if (q.search) {
    where.push('(r.reference LIKE ? OR r.title LIKE ? OR c.name LIKE ? OR c.email LIKE ?)');
    const like = `%${q.search}%`;
    params.push(like, like, like, like);
  }
  const whereSql = `WHERE ${where.join(' AND ')}`;
  const total = db
    .prepare(`SELECT COUNT(*) AS n FROM service_requests r JOIN customers c ON c.id = r.customer_id ${whereSql}`)
    .get(...params).n;
  const rows = db
    .prepare(`${SELECT} ${whereSql} ORDER BY ${SORTS[q.sort]}, r.id DESC LIMIT ? OFFSET ?`)
    .all(...params, q.pageSize, (q.page - 1) * q.pageSize);
  return { data: rows.map((r) => toDto(r, user)), page: q.page, pageSize: q.pageSize, total };
}

// ---------- Reference data checks ----------

function assertCustomerAndAddress(customerId, addressId) {
  if (!db.prepare('SELECT 1 FROM customers WHERE id = ?').get(customerId))
    throw badRequest('Customer does not exist', [{ field: 'customerId', message: 'Customer does not exist' }]);
  if (!db.prepare('SELECT 1 FROM customer_addresses WHERE id = ? AND customer_id = ?').get(addressId, customerId))
    throw badRequest('Service address does not belong to this customer', [
      { field: 'addressId', message: 'Choose one of the customer’s service addresses' },
    ]);
}

function assertCategory(categoryId) {
  if (!db.prepare('SELECT 1 FROM categories WHERE id = ? AND is_active = 1').get(categoryId))
    throw badRequest('Category does not exist', [{ field: 'categoryId', message: 'Choose a valid category' }]);
}

const today = () => new Date().toISOString().slice(0, 10);

function assertNotPast(date) {
  if (date < today())
    throw badRequest('Preferred appointment date cannot be in the past', [
      { field: 'preferredDate', message: 'Choose today or a future date' },
    ]);
}

// ---------- Commands ----------

export function create(input, user) {
  assertCustomerAndAddress(input.customerId, input.addressId);
  assertCategory(input.categoryId);
  assertNotPast(input.preferredDate);

  const id = transaction(() => {
    const now = nowIso();
    const newId = Number(
      db
        .prepare(
          `INSERT INTO service_requests
             (customer_id, address_id, category_id, title, description, priority, preferred_date, status, created_by, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'OPEN', ?, ?, ?)`
        )
        .run(
          input.customerId,
          input.addressId,
          input.categoryId,
          input.title,
          input.description,
          input.priority,
          input.preferredDate,
          user.id,
          now,
          now
        ).lastInsertRowid
    );
    const reference = `SR-${String(newId).padStart(5, '0')}`;
    db.prepare('UPDATE service_requests SET reference = ? WHERE id = ?').run(reference, newId);
    activity.record({
      entityType: 'REQUEST',
      entityId: newId,
      action: 'REQUEST_CREATED',
      toStatus: 'OPEN',
      message: `Request ${reference} created with ${input.priority} priority`,
      actorId: user.id,
      at: now,
    });
    return newId;
  });
  return getById(id, user);
}

const EDITABLE = {
  addressId: 'address_id',
  categoryId: 'category_id',
  title: 'title',
  description: 'description',
  priority: 'priority',
  preferredDate: 'preferred_date',
};

export function update(id, input, user) {
  const row = loadVisible(id, user);
  if (!canWork(user, row)) throw forbidden('Only the assigned staff member or a manager can edit this request');
  if (isFinal(row.status))
    throw unprocessable(`A ${row.status.toLowerCase()} request can no longer be edited`, 'REQUEST_CLOSED');
  if (input.addressId !== undefined) assertCustomerAndAddress(row.customer_id, input.addressId);
  if (input.categoryId !== undefined) assertCategory(input.categoryId);
  if (input.preferredDate !== undefined && input.preferredDate !== row.preferred_date) assertNotPast(input.preferredDate);

  const changes = {};
  for (const [key, col] of Object.entries(EDITABLE)) {
    if (input[key] !== undefined && input[key] !== row[col]) changes[key] = { from: row[col], to: input[key] };
  }
  if (Object.keys(changes).length === 0) return getById(id, user);

  transaction(() => {
    const now = nowIso();
    const sets = Object.keys(changes).map((k) => `${EDITABLE[k]} = ?`);
    const result = db
      .prepare(`UPDATE service_requests SET ${sets.join(', ')}, updated_at = ? WHERE id = ? AND status = ?`)
      .run(...Object.keys(changes).map((k) => input[k]), now, id, row.status);
    if (result.changes === 0) throw staleConflict();
    activity.record({
      entityType: 'REQUEST',
      entityId: id,
      action: 'REQUEST_UPDATED',
      message: `Updated ${Object.keys(changes).join(', ')}`,
      metadata: { changes },
      actorId: user.id,
      at: now,
    });
  });
  return getById(id, user);
}

const staleConflict = () =>
  conflict('This request was changed by someone else. Refresh and try again.', 'STALE_REQUEST');

function invalidTransition(from, to) {
  return unprocessable(`Cannot change status from ${from} to ${to}`, 'INVALID_STATUS_TRANSITION', {
    from,
    to,
  });
}

/**
 * Applies a status change atomically. The UPDATE only succeeds if the status
 * is still what we read, so two people acting at once cannot both win.
 */
function applyTransition(row, user, { toStatus, set, action, message, metadata }) {
  transaction(() => {
    const now = nowIso();
    const cols = Object.keys(set);
    const result = db
      .prepare(
        `UPDATE service_requests SET status = ?, ${cols.map((c) => `${c} = ?`).join(', ')}${cols.length ? ', ' : ''}updated_at = ?
         WHERE id = ? AND status = ? AND assigned_to IS ?`
      )
      .run(toStatus, ...cols.map((c) => (set[c] === '$now' ? now : set[c])), now, row.id, row.status, row.assigned_to);
    if (result.changes === 0) throw staleConflict();
    activity.record({
      entityType: 'REQUEST',
      entityId: row.id,
      action,
      fromStatus: row.status,
      toStatus,
      message,
      metadata,
      actorId: user.id,
      at: now,
    });
  });
}

export function assign(id, { assigneeId, note }, user) {
  const row = loadVisible(id, user);
  if (!canPerform(user, row, 'ASSIGNED')) throw forbidden('Only managers can assign requests');
  if (!canTransition(row.status, 'ASSIGNED')) throw invalidTransition(row.status, 'ASSIGNED');

  const assignee = db.prepare('SELECT id, name, role, is_active FROM users WHERE id = ?').get(assigneeId);
  if (!assignee || !assignee.is_active || assignee.role !== ROLES.STAFF)
    throw badRequest('Assignee must be an active staff member', [
      { field: 'assigneeId', message: 'Choose an active staff member' },
    ]);
  if (assignee.id === row.assigned_to)
    throw unprocessable(`Request is already assigned to ${assignee.name}`, 'ALREADY_ASSIGNED');

  const reassign = row.assigned_to !== null;
  applyTransition(row, user, {
    toStatus: 'ASSIGNED',
    set: { assigned_to: assignee.id },
    action: reassign ? 'REQUEST_REASSIGNED' : 'REQUEST_ASSIGNED',
    message: reassign
      ? `Reassigned from ${row.assignee_name} to ${assignee.name}${note ? `: ${note}` : ''}`
      : `Assigned to ${assignee.name}${note ? `: ${note}` : ''}`,
    metadata: { assigneeId: assignee.id, previousAssigneeId: row.assigned_to, note },
  });
  return getById(id, user);
}

export function changeStatus(id, { status, note }, user) {
  const row = loadVisible(id, user);
  if (!canPerform(user, row, status)) {
    throw forbidden(
      status === 'CANCELLED'
        ? 'Only managers can cancel requests'
        : 'Only the assigned staff member or a manager can update this request'
    );
  }
  if (!canTransition(row.status, status)) throw invalidTransition(row.status, status);

  if (status === 'IN_PROGRESS') {
    applyTransition(row, user, {
      toStatus: status,
      set: {},
      action: 'STATUS_CHANGED',
      message: `Work started${note ? `: ${note}` : ''}`,
      metadata: note ? { note } : undefined,
    });
  } else if (status === 'RESOLVED') {
    applyTransition(row, user, {
      toStatus: status,
      set: { resolution_note: note, resolved_at: '$now' },
      action: 'STATUS_CHANGED',
      message: `Resolved: ${note}`,
      metadata: { note },
    });
  } else if (status === 'CANCELLED') {
    applyTransition(row, user, {
      toStatus: status,
      set: { cancel_reason: note, cancelled_at: '$now' },
      action: 'STATUS_CHANGED',
      message: `Cancelled: ${note}`,
      metadata: { note },
    });
  }
  return getById(id, user);
}

export function addNote(id, { note }, user) {
  const row = loadVisible(id, user);
  if (!canWork(user, row)) throw forbidden('Only the assigned staff member or a manager can add notes');
  transaction(() =>
    activity.record({
      entityType: 'REQUEST',
      entityId: id,
      action: 'NOTE_ADDED',
      message: note,
      actorId: user.id,
    })
  );
  return getById(id, user);
}

/** Records the customer's satisfaction rating (1–5) for a resolved request. Once only. */
export function recordFeedback(id, { rating, comment }, user) {
  const row = loadVisible(id, user);
  if (!canWork(user, row)) throw forbidden('Only the assigned staff member or a manager can record feedback');
  if (row.status !== 'RESOLVED') {
    throw unprocessable('Feedback can only be recorded for resolved requests', 'INVALID_STATE', { status: row.status });
  }
  if (row.satisfaction_rating != null || !canRecordFeedback(user, row)) {
    throw conflict('Feedback has already been recorded for this request', 'FEEDBACK_EXISTS');
  }
  transaction(() => {
    const now = nowIso();
    const result = db
      .prepare(
        `UPDATE service_requests SET satisfaction_rating = ?, satisfaction_comment = ?, rated_at = ?, rated_by = ?
         WHERE id = ? AND satisfaction_rating IS NULL AND status = 'RESOLVED'`
      )
      .run(rating, comment || null, now, user.id, row.id);
    if (result.changes === 0) throw conflict('Feedback has already been recorded for this request', 'FEEDBACK_EXISTS');
    activity.record({
      entityType: 'REQUEST',
      entityId: row.id,
      action: 'FEEDBACK_RECORDED',
      message: `Customer rated the service ${rating}/5${comment ? `: ${comment}` : ''}`,
      metadata: { rating, comment: comment || null },
      actorId: user.id,
      at: now,
    });
  });
  return getById(id, user);
}
