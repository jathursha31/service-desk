/**
 * Service-level targets: how long a request may take from creation to resolution.
 * One source of truth shared by the request DTO, the dashboard and analytics.
 */
export const SLA_HOURS = { URGENT: 24, HIGH: 48, MEDIUM: 120, LOW: 240 };

/** Share of the window left at which a request counts as "at risk". */
export const AT_RISK_SHARE = 0.25;

const HOUR = 60 * 60 * 1000;

/**
 * SLA state for one request.
 *  ON_TRACK / AT_RISK / BREACHED  while it is still open
 *  MET / MISSED                   once resolved
 *  null                           when cancelled (no SLA applies)
 */
export function slaFor({ priority, status, createdAt, resolvedAt }, now = Date.now()) {
  if (status === 'CANCELLED') return null;
  const hours = SLA_HOURS[priority];
  const start = new Date(createdAt).getTime();
  const due = start + hours * HOUR;
  const base = { targetHours: hours, dueAt: new Date(due).toISOString() };
  if (status === 'RESOLVED') {
    const end = new Date(resolvedAt).getTime();
    return { ...base, state: end <= due ? 'MET' : 'MISSED', elapsedHours: round1((end - start) / HOUR) };
  }
  const remaining = due - now;
  const state = remaining < 0 ? 'BREACHED' : remaining <= hours * HOUR * AT_RISK_SHARE ? 'AT_RISK' : 'ON_TRACK';
  return { ...base, state, remainingHours: round1(remaining / HOUR), elapsedHours: round1((now - start) / HOUR) };
}

const round1 = (n) => Math.round(n * 10) / 10;
