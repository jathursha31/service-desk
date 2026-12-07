import { db } from '../db/index.js';
import { ROLES } from '../domain/workflow.js';

const insertStmt = db.prepare(`
  INSERT INTO activity_log (entity_type, entity_id, action, from_status, to_status, message, metadata, actor_id, created_at)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
`);

/** Records who did what and when. Call inside the same transaction as the change itself. */
export function record({ entityType, entityId, action, fromStatus = null, toStatus = null, message, metadata, actorId, at }) {
  insertStmt.run(
    entityType,
    entityId,
    action,
    fromStatus,
    toStatus,
    message,
    metadata ? JSON.stringify(metadata) : null,
    actorId,
    at || new Date().toISOString()
  );
}

const SELECT = `
  SELECT a.id, a.entity_type, a.entity_id, a.action, a.from_status, a.to_status, a.message, a.metadata,
         a.created_at, a.actor_id, u.name AS actor_name, u.role AS actor_role,
         CASE a.entity_type
           WHEN 'REQUEST'  THEN (SELECT reference FROM service_requests WHERE id = a.entity_id)
           WHEN 'CUSTOMER' THEN (SELECT name FROM customers WHERE id = a.entity_id)
         END AS entity_label
  FROM activity_log a
  JOIN users u ON u.id = a.actor_id
`;

export function toActivityDto(row) {
  return {
    id: row.id,
    entityType: row.entity_type,
    entityId: row.entity_id,
    entityLabel: row.entity_label,
    action: row.action,
    fromStatus: row.from_status,
    toStatus: row.to_status,
    message: row.message,
    metadata: row.metadata ? JSON.parse(row.metadata) : null,
    actor: { id: row.actor_id, name: row.actor_name, role: row.actor_role },
    createdAt: row.created_at,
  };
}

export function forEntity(entityType, entityId) {
  return db
    .prepare(`${SELECT} WHERE a.entity_type = ? AND a.entity_id = ? ORDER BY a.created_at DESC, a.id DESC`)
    .all(entityType, entityId)
    .map(toActivityDto);
}

/**
 * Activity feed. Managers see everything. Staff see their own actions and
 * the history of requests they are assigned to or created.
 */
export function list(user, { entityType, actorId, page = 1, pageSize = 25 } = {}) {
  const where = [];
  const params = [];
  if (user.role !== ROLES.MANAGER) {
    where.push(`(a.actor_id = ? OR (a.entity_type = 'REQUEST' AND a.entity_id IN
      (SELECT id FROM service_requests WHERE assigned_to = ? OR created_by = ?)))`);
    params.push(user.id, user.id, user.id);
  }
  if (entityType) {
    where.push('a.entity_type = ?');
    params.push(entityType);
  }
  if (actorId) {
    where.push('a.actor_id = ?');
    params.push(actorId);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const total = db.prepare(`SELECT COUNT(*) AS n FROM activity_log a ${whereSql}`).get(...params).n;
  const rows = db
    .prepare(`${SELECT} ${whereSql} ORDER BY a.created_at DESC, a.id DESC LIMIT ? OFFSET ?`)
    .all(...params, pageSize, (page - 1) * pageSize);
  return { data: rows.map(toActivityDto), page, pageSize, total };
}
