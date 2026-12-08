import { Router } from 'express';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import { db } from '../db/index.js';
import { authenticate, requireRole, signToken } from '../middleware/auth.js';
import { parse } from '../utils/validate.js';
import { unauthorized } from '../utils/errors.js';
import * as S from '../schemas.js';
import * as customers from '../services/customerService.js';
import * as requests from '../services/requestService.js';
import * as dashboard from '../services/dashboardService.js';
import * as activity from '../services/activityService.js';
import * as analytics from '../services/analyticsService.js';
import { SLA_HOURS } from '../domain/sla.js';
import { PRIORITIES, STATUSES, TRANSITIONS } from '../domain/workflow.js';

export const router = Router();
const MANAGER = 'MANAGER';
const idOf = (req, key = 'id') => parse(S.idParam, { id: req.params[key] }).id;

// ---------- Health & auth ----------

router.get('/health', (_req, res) => res.json({ status: 'ok', time: new Date().toISOString() }));

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: process.env.NODE_ENV === 'test' ? 1000 : 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: { code: 'TOO_MANY_REQUESTS', message: 'Too many login attempts, try again in 15 minutes' } },
});

// Compared against when the email is unknown, so response time does not reveal which emails exist.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 10);

router.post('/auth/login', loginLimiter, (req, res) => {
  const { email, password } = parse(S.loginSchema, req.body);
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  const ok = bcrypt.compareSync(password, user?.password_hash || DUMMY_HASH);
  if (!user || !ok || !user.is_active) throw unauthorized('Invalid email or password');
  res.json({
    token: signToken(user),
    user: { id: user.id, name: user.name, email: user.email, role: user.role },
  });
});

// Everything below requires a valid token.
router.use(authenticate);

router.get('/auth/me', (req, res) => res.json({ user: req.user }));

// ---------- Reference data ----------

router.get('/meta', (_req, res) => {
  const categories = db.prepare('SELECT id, name, description FROM categories WHERE is_active = 1 ORDER BY name').all();
  res.json({ statuses: STATUSES, priorities: PRIORITIES, transitions: TRANSITIONS, slaHours: SLA_HOURS, categories });
});

router.get('/users', requireRole(MANAGER), (req, res) => {
  const role = req.query.role === 'STAFF' || req.query.role === 'MANAGER' ? req.query.role : null;
  const rows = db
    .prepare(
      `SELECT id, name, email, role FROM users WHERE is_active = 1 ${role ? 'AND role = ?' : ''} ORDER BY name`
    )
    .all(...(role ? [role] : []));
  res.json({ data: rows });
});

// ---------- Customers ----------

router.get('/customers', (req, res) => res.json(customers.list(parse(S.customerQuerySchema, req.query))));
router.get('/customers/cities', (_req, res) => res.json({ data: customers.cities() }));
router.post('/customers', (req, res) =>
  res.status(201).json(customers.create(parse(S.createCustomerSchema, req.body), req.user))
);
router.get('/customers/:id', (req, res) => res.json(customers.getById(idOf(req))));
router.put('/customers/:id', (req, res) =>
  res.json(customers.update(idOf(req), parse(S.updateCustomerSchema, req.body), req.user))
);
router.delete('/customers/:id', requireRole(MANAGER), (req, res) => {
  customers.remove(idOf(req), req.user);
  res.status(204).end();
});
router.get('/customers/:id/activity', (req, res) => {
  const id = idOf(req);
  customers.getById(id); // 404 if missing
  res.json({ data: activity.forEntity('CUSTOMER', id) });
});

router.post('/customers/:id/addresses', (req, res) =>
  res.status(201).json(customers.addAddress(idOf(req), parse(S.addressSchema, req.body), req.user))
);
router.put('/customers/:id/addresses/:addressId', (req, res) =>
  res.json(customers.updateAddress(idOf(req), idOf(req, 'addressId'), parse(S.addressSchema, req.body), req.user))
);
router.delete('/customers/:id/addresses/:addressId', (req, res) =>
  res.json(customers.removeAddress(idOf(req), idOf(req, 'addressId'), req.user))
);

// ---------- Service requests ----------

router.get('/requests', (req, res) => res.json(requests.list(req.user, parse(S.requestQuerySchema, req.query))));
router.post('/requests', (req, res) =>
  res.status(201).json(requests.create(parse(S.createRequestSchema, req.body), req.user))
);
// CSV export of the requests this user can see, with the same filters as the list (no paging).
const csvCell = (v) => {
  let s = v === null || v === undefined ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // stop spreadsheet formula injection
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
router.get('/requests/export.csv', (req, res) => {
  const q = { ...parse(S.requestQuerySchema, req.query), page: 1, pageSize: 100000 };
  const { data } = requests.list(req.user, q);
  const header = ['Reference', 'Title', 'Status', 'Priority', 'Category', 'Customer', 'Customer email', 'City',
    'Assignee', 'Preferred date', 'Created at', 'Updated at', 'Resolved at', 'Resolution note', 'Cancel reason'];
  const lines = data.map((r) => [r.reference, r.title, r.status, r.priority, r.category.name, r.customer.name, r.customer.email,
    r.address.city, r.assignee?.name, r.preferredDate, r.createdAt, r.updatedAt, r.resolvedAt, r.resolutionNote, r.cancelReason]);
  const csv = [header, ...lines].map((row) => row.map(csvCell).join(',')).join('\r\n');
  res.set('Content-Type', 'text/csv; charset=utf-8');
  res.set('Content-Disposition', `attachment; filename="service-requests-${new Date().toISOString().slice(0, 10)}.csv"`);
  res.send('\uFEFF' + csv); // BOM so Excel opens it as UTF-8
});
router.get('/requests/:id', (req, res) => res.json(requests.getById(idOf(req), req.user)));
router.patch('/requests/:id', (req, res) =>
  res.json(requests.update(idOf(req), parse(S.updateRequestSchema, req.body), req.user))
);
router.post('/requests/:id/assign', (req, res) =>
  res.json(requests.assign(idOf(req), parse(S.assignSchema, req.body), req.user))
);
router.post('/requests/:id/status', (req, res) =>
  res.json(requests.changeStatus(idOf(req), parse(S.statusSchema, req.body), req.user))
);
router.post('/requests/:id/feedback', (req, res) =>
  res.status(201).json(requests.recordFeedback(idOf(req), parse(S.feedbackSchema, req.body), req.user))
);
router.post('/requests/:id/notes', (req, res) =>
  res.status(201).json(requests.addNote(idOf(req), parse(S.noteSchema, req.body), req.user))
);

// ---------- Dashboard & activity ----------

router.get('/analytics', (req, res) => res.json(analytics.report(req.user, parse(S.analyticsQuerySchema, req.query))));
router.get('/dashboard', (req, res) => res.json(dashboard.summary(req.user)));
router.get('/activity', (req, res) => res.json(activity.list(req.user, parse(S.activityQuerySchema, req.query))));
