import { db } from '../db/index.js';
import { PRIORITIES, ROLES, STATUSES } from '../domain/workflow.js';
import { scopeFor } from './requestService.js';
import { slaFor } from '../domain/sla.js';
import * as activity from './activityService.js';

/** Counts by status and priority, plus workload and recent activity. Staff see only their own requests. */
export function summary(user) {
  const scope = scopeFor(user);
  const byStatus = Object.fromEntries(STATUSES.map((s) => [s, 0]));
  const byPriority = Object.fromEntries(PRIORITIES.map((p) => [p, 0]));
  const activeByPriority = Object.fromEntries(PRIORITIES.map((p) => [p, 0]));
  const matrix = Object.fromEntries(STATUSES.map((s) => [s, Object.fromEntries(PRIORITIES.map((p) => [p, 0]))]));

  const rows = db
    .prepare(`SELECT status, priority, COUNT(*) AS n FROM service_requests r WHERE ${scope.sql} GROUP BY status, priority`)
    .all(...scope.params);
  let total = 0;
  for (const { status, priority, n } of rows) {
    byStatus[status] += n;
    byPriority[priority] += n;
    matrix[status][priority] = n;
    if (status !== 'RESOLVED' && status !== 'CANCELLED') activeByPriority[priority] += n;
    total += n;
  }

  const today = new Date().toISOString().slice(0, 10);
  const overdue = db
    .prepare(
      `SELECT COUNT(*) AS n FROM service_requests r
       WHERE ${scope.sql} AND r.status NOT IN ('RESOLVED','CANCELLED') AND r.preferred_date < ?`
    )
    .get(...scope.params, today).n;

  const openRows = db
    .prepare(`SELECT priority, status, created_at FROM service_requests r WHERE ${scope.sql} AND r.status NOT IN ('RESOLVED','CANCELLED')`)
    .all(...scope.params);
  const slaStates = openRows.map((r) => slaFor({ priority: r.priority, status: r.status, createdAt: r.created_at }).state);

  const result = {
    totals: {
      slaBreached: slaStates.filter((s) => s === 'BREACHED').length,
      slaAtRisk: slaStates.filter((s) => s === 'AT_RISK').length,
      requests: total,
      active: byStatus.OPEN + byStatus.ASSIGNED + byStatus.IN_PROGRESS,
      unassigned: byStatus.OPEN,
      overdue,
    },
    byStatus,
    byPriority,
    activeByPriority,
    matrix,
    recentActivity: activity.list(user, { page: 1, pageSize: 8 }).data,
  };

  if (user.role === ROLES.MANAGER) {
    result.totals.customers = db.prepare('SELECT COUNT(*) AS n FROM customers').get().n;
    result.workload = db
      .prepare(
        `SELECT u.id, u.name,
           SUM(CASE WHEN r.status = 'ASSIGNED' THEN 1 ELSE 0 END) AS assigned,
           SUM(CASE WHEN r.status = 'IN_PROGRESS' THEN 1 ELSE 0 END) AS inProgress,
           SUM(CASE WHEN r.status = 'RESOLVED' THEN 1 ELSE 0 END) AS resolved
         FROM users u LEFT JOIN service_requests r ON r.assigned_to = u.id
         WHERE u.role = 'STAFF' AND u.is_active = 1
         GROUP BY u.id ORDER BY u.name`
      )
      .all()
      .map((w) => ({ ...w, assigned: w.assigned || 0, inProgress: w.inProgress || 0, resolved: w.resolved || 0 }));
  }
  return result;
}
