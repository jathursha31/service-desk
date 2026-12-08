/**
 * Service-request lifecycle rules. This is the single source of truth for
 * which status changes are legal and who may perform them.
 *
 *   OPEN ──assign──▶ ASSIGNED ──start──▶ IN_PROGRESS ──resolve──▶ RESOLVED
 *     │                │  ▲ reassign         │  │ reassign (back to ASSIGNED)
 *     │                └──┘                  │  └──────────────▶ ASSIGNED
 *     └───────── cancel (manager) ──────────┴──────────────────▶ CANCELLED
 *
 * RESOLVED and CANCELLED are final.
 */

export const STATUSES = ['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'RESOLVED', 'CANCELLED'];
export const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'];
export const ROLES = { MANAGER: 'MANAGER', STAFF: 'STAFF' };
export const FINAL_STATUSES = ['RESOLVED', 'CANCELLED'];

/** Legal transitions: from -> allowed targets. */
export const TRANSITIONS = {
  OPEN: ['ASSIGNED', 'CANCELLED'],
  ASSIGNED: ['ASSIGNED', 'IN_PROGRESS', 'CANCELLED'],
  IN_PROGRESS: ['ASSIGNED', 'RESOLVED', 'CANCELLED'],
  RESOLVED: [],
  CANCELLED: [],
};

export const isFinal = (status) => FINAL_STATUSES.includes(status);
export const canTransition = (from, to) => (TRANSITIONS[from] || []).includes(to);

const isManager = (user) => user.role === ROLES.MANAGER;
const isAssignee = (user, request) => request.assigned_to === user.id;

/** Can this user see the request at all? Managers see everything; staff see requests assigned to or created by them. */
export function canView(user, request) {
  return isManager(user) || isAssignee(user, request) || request.created_by === user.id;
}

/** Can this user change the request (edit details, move status, add notes)? */
export function canWork(user, request) {
  return isManager(user) || isAssignee(user, request);
}

/**
 * Who may move a request into a target status.
 *  - ASSIGNED (assign / reassign) and CANCELLED: managers only.
 *  - IN_PROGRESS and RESOLVED: the assigned staff member, or a manager.
 */
export function canPerform(user, request, toStatus) {
  if (toStatus === 'ASSIGNED' || toStatus === 'CANCELLED') return isManager(user);
  if (toStatus === 'IN_PROGRESS' || toStatus === 'RESOLVED') return canWork(user, request);
  return false;
}

/** Customer feedback: once, on a resolved request, by its technician or a manager. */
export function canRecordFeedback(user, request) {
  return request.status === 'RESOLVED' && request.satisfaction_rating == null && canWork(user, request);
}

/** Actions the UI should offer this user for this request. */
export function allowedActions(user, request) {
  const actions = [];
  const s = request.status;
  if (canWork(user, request) && !isFinal(s)) actions.push('edit');
  if (canWork(user, request)) actions.push('note');
  if (canTransition(s, 'ASSIGNED') && canPerform(user, request, 'ASSIGNED')) actions.push('assign');
  if (canTransition(s, 'IN_PROGRESS') && canPerform(user, request, 'IN_PROGRESS')) actions.push('start');
  if (canTransition(s, 'RESOLVED') && canPerform(user, request, 'RESOLVED')) actions.push('resolve');
  if (canTransition(s, 'CANCELLED') && canPerform(user, request, 'CANCELLED')) actions.push('cancel');
  if (canRecordFeedback(user, request)) actions.push('feedback');
  return actions;
}
