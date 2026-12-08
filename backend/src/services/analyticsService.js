import { db } from '../db/index.js';
import { PRIORITIES, ROLES } from '../domain/workflow.js';
import { SLA_HOURS, slaFor } from '../domain/sla.js';
import { scopeFor } from './requestService.js';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const round1 = (n) => (n == null || Number.isNaN(n) ? null : Math.round(n * 10) / 10);
const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
function median(xs) {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
const pct = (part, whole) => (whole ? Math.round((part / whole) * 100) : null);

/**
 * Performance over the last `days` days: throughput, resolution time, SLA compliance,
 * satisfaction and (for managers) a per-technician breakdown. Staff see their own work only.
 */
export function report(user, { days = 30 } = {}) {
  const scope = scopeFor(user);
  const now = Date.now();
  const sinceMs = now - days * DAY;
  const since = new Date(sinceMs).toISOString();

  const rows = db
    .prepare(
      `SELECT r.id, r.reference, r.title, r.priority, r.status, r.created_at, r.resolved_at, r.assigned_to,
              r.satisfaction_rating, r.satisfaction_comment, r.rated_at,
              cat.name AS category, c.name AS customer, u.name AS assignee
       FROM service_requests r
       JOIN categories cat ON cat.id = r.category_id
       JOIN customers c ON c.id = r.customer_id
       LEFT JOIN users u ON u.id = r.assigned_to
       WHERE ${scope.sql} AND (r.created_at >= ? OR r.resolved_at >= ? OR r.rated_at >= ? OR r.status NOT IN ('RESOLVED', 'CANCELLED'))`
    )
    .all(...scope.params, since, since, since)
    .map((r) => ({
      ...r,
      sla: slaFor({ priority: r.priority, status: r.status, createdAt: r.created_at, resolvedAt: r.resolved_at }, now),
      hours: r.resolved_at ? (new Date(r.resolved_at) - new Date(r.created_at)) / HOUR : null,
    }));

  const created = rows.filter((r) => r.created_at >= since);
  const resolved = rows.filter((r) => r.resolved_at && r.resolved_at >= since);
  const open = rows.filter((r) => !['RESOLVED', 'CANCELLED'].includes(r.status));
  const rated = rows.filter((r) => r.rated_at && r.rated_at >= since);
  const met = resolved.filter((r) => r.sla?.state === 'MET').length;

  // Daily created / resolved series, oldest first.
  const trend = Array.from({ length: days }, (_, i) => {
    const date = new Date(now - (days - 1 - i) * DAY).toISOString().slice(0, 10);
    return { date, created: 0, resolved: 0 };
  });
  const byDate = Object.fromEntries(trend.map((d) => [d.date, d]));
  for (const r of created) if (byDate[r.created_at.slice(0, 10)]) byDate[r.created_at.slice(0, 10)].created += 1;
  for (const r of resolved) if (byDate[r.resolved_at.slice(0, 10)]) byDate[r.resolved_at.slice(0, 10)].resolved += 1;

  const byPriority = PRIORITIES.map((p) => {
    const done = resolved.filter((r) => r.priority === p);
    return {
      priority: p,
      targetHours: SLA_HOURS[p],
      resolved: done.length,
      avgHours: round1(avg(done.map((r) => r.hours))),
      compliance: pct(done.filter((r) => r.sla.state === 'MET').length, done.length),
    };
  });

  const categories = {};
  for (const r of created) {
    const c = (categories[r.category] ||= { name: r.category, created: 0, resolved: 0 });
    c.created += 1;
    if (r.status === 'RESOLVED') c.resolved += 1;
  }

  const distribution = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  for (const r of rated) distribution[r.satisfaction_rating] += 1;

  const result = {
    days,
    since,
    totals: {
      created: created.length,
      resolved: resolved.length,
      avgResolutionHours: round1(avg(resolved.map((r) => r.hours))),
      medianResolutionHours: round1(median(resolved.map((r) => r.hours))),
      slaCompliance: pct(met, resolved.length),
      openBreached: open.filter((r) => r.sla.state === 'BREACHED').length,
      openAtRisk: open.filter((r) => r.sla.state === 'AT_RISK').length,
      avgRating: round1(avg(rated.map((r) => r.satisfaction_rating))),
      ratings: rated.length,
    },
    trend,
    byPriority,
    byCategory: Object.values(categories).sort((a, b) => b.created - a.created),
    satisfaction: { distribution },
    recentFeedback: rated
      .filter((r) => r.satisfaction_comment)
      .sort((a, b) => b.rated_at.localeCompare(a.rated_at))
      .slice(0, 5)
      .map((r) => ({ id: r.id, reference: r.reference, customer: r.customer, assignee: r.assignee, rating: r.satisfaction_rating, comment: r.satisfaction_comment, ratedAt: r.rated_at })),
    attention: open
      .filter((r) => r.sla.state !== 'ON_TRACK')
      .sort((a, b) => a.sla.remainingHours - b.sla.remainingHours)
      .slice(0, 6)
      .map((r) => ({ id: r.id, reference: r.reference, title: r.title, priority: r.priority, status: r.status, assignee: r.assignee, sla: r.sla })),
  };

  if (user.role === ROLES.MANAGER) {
    const staff = db.prepare("SELECT id, name FROM users WHERE role = 'STAFF' AND is_active = 1 ORDER BY name").all();
    result.team = staff.map((s) => {
      const done = resolved.filter((r) => r.assigned_to === s.id);
      const ratings = rated.filter((r) => r.assigned_to === s.id).map((r) => r.satisfaction_rating);
      return {
        id: s.id,
        name: s.name,
        open: open.filter((r) => r.assigned_to === s.id).length,
        resolved: done.length,
        avgHours: round1(avg(done.map((r) => r.hours))),
        compliance: pct(done.filter((r) => r.sla.state === 'MET').length, done.length),
        avgRating: round1(avg(ratings)),
        ratings: ratings.length,
      };
    });
  }
  return result;
}
