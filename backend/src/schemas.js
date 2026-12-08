import { z } from 'zod';

// zod 4: `error` receives the issue; input === undefined means the field was not sent.
const msg = (missing, wrong = missing) => ({ error: (iss) => (iss.input === undefined ? missing : wrong) });
import { PRIORITIES, STATUSES } from './domain/workflow.js';

const required = (label, max = 200) =>
  z
    .string(msg(`${label} is required`, `${label} must be text`))
    .trim()
    .min(1, `${label} is required`)
    .max(max, `${label} must be at most ${max} characters`);

const optionalText = (max = 200) =>
  z
    .string()
    .trim()
    .max(max, `Must be at most ${max} characters`)
    .optional()
    .nullable()
    .transform((v) => (v ? v : null));

// Accepts numbers or numeric strings (route params, query strings). Blank counts as missing.
const id = (label) =>
  z.preprocess(
    (v) => (v === '' || v === null || v === undefined ? undefined : Number(v)),
    z
      .number(msg(`${label} is required`, `${label} must be a number`))
      .int(`${label} must be a whole number`)
      .positive(`${label} is required`)
  );

const isoDate = (label) =>
  z
    .string(msg(`${label} is required`, `${label} must be text`))
    .min(1, `${label} is required`)
    .regex(/^\d{4}-\d{2}-\d{2}$/, `${label} must be a date in YYYY-MM-DD format`)
    .refine((s) => {
      const d = new Date(`${s}T00:00:00Z`);
      return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
    }, `${label} is not a real calendar date`);

// ---------- Auth ----------
export const loginSchema = z.object({
  email: required('Email').email('Email is not valid').toLowerCase(),
  password: z.string(msg('Password is required', 'Password must be text')).min(1, 'Password is required').max(200),
});

// ---------- Customers ----------
export const addressSchema = z.object({
  label: optionalText(50).transform((v) => v || 'Main'),
  line1: required('Address line 1'),
  line2: optionalText(),
  city: required('City', 100),
  state: optionalText(100),
  postalCode: optionalText(20),
  country: required('Country', 100),
  isPrimary: z.boolean().optional().default(false),
});

const customerFields = {
  name: required('Name', 120),
  email: required('Email', 254).email('Email is not valid').toLowerCase(),
  phone: required('Phone', 30).regex(/^\+?[0-9 ()-]{7,20}$/, 'Phone must be 7-20 digits and may include + ( ) - and spaces'),
  company: optionalText(120),
  notes: optionalText(1000),
};

export const createCustomerSchema = z.object({
  ...customerFields,
  addresses: z
    .array(addressSchema, msg('At least one service address is required', 'Addresses must be a list'))
    .min(1, 'At least one service address is required')
    .max(10, 'At most 10 addresses'),
});

export const updateCustomerSchema = z.object(customerFields);

export const customerQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  city: z.string().trim().max(100).optional(),
  sort: z.enum(['name', '-name', 'createdAt', '-createdAt']).optional().default('name'),
  page: z.coerce.number().int().min(1).optional().default(1),
  pageSize: z.coerce.number().int().min(1).max(100).optional().default(10),
});

// ---------- Requests ----------
const priority = z.enum(PRIORITIES, msg('Priority is required', `Priority must be one of ${PRIORITIES.join(', ')}`));

export const createRequestSchema = z.object({
  customerId: id('Customer'),
  addressId: id('Service address'),
  categoryId: id('Category'),
  title: required('Title', 150),
  description: required('Description', 4000),
  priority,
  preferredDate: isoDate('Preferred appointment date'),
});

export const updateRequestSchema = z
  .object({
    addressId: id('Service address'),
    categoryId: id('Category'),
    title: required('Title', 150),
    description: required('Description', 4000),
    priority,
    preferredDate: isoDate('Preferred appointment date'),
  })
  .partial()
  .strict()
  .refine((o) => Object.keys(o).length > 0, 'Provide at least one field to update');

export const assignSchema = z.object({ assigneeId: id('Assignee'), note: optionalText(1000) });

export const statusSchema = z
  .object({
    status: z.enum(['IN_PROGRESS', 'RESOLVED', 'CANCELLED'], {
      error: 'Status must be IN_PROGRESS, RESOLVED or CANCELLED (use /assign to assign)',
    }),
    note: optionalText(2000),
  })
  .superRefine((o, ctx) => {
    if (o.status === 'RESOLVED' && !o.note)
      ctx.addIssue({ code: 'custom', path: ['note'], message: 'A resolution note is required to resolve a request' });
    if (o.status === 'CANCELLED' && !o.note)
      ctx.addIssue({ code: 'custom', path: ['note'], message: 'A reason is required to cancel a request' });
  });

export const feedbackSchema = z.object({
  rating: z.preprocess(
    (v) => (v === '' || v === null || v === undefined ? undefined : Number(v)),
    z.number(msg('Rating is required', 'Rating must be a number')).int('Rating must be a whole number').min(1, 'Rating must be between 1 and 5').max(5, 'Rating must be between 1 and 5')
  ),
  comment: optionalText(1000),
});

export const analyticsQuerySchema = z.object({
  days: z.coerce.number().int().refine((d) => [7, 30, 90].includes(d), 'days must be 7, 30 or 90').optional().default(30),
});

export const noteSchema = z.object({ note: required('Note', 2000) });

const csvEnum = (values) =>
  z
    .string()
    .optional()
    .transform((s) => (s ? s.split(',').map((x) => x.trim().toUpperCase()).filter(Boolean) : []))
    .refine((arr) => arr.every((x) => values.includes(x)), `Must be any of ${values.join(', ')}`);

export const requestQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  status: csvEnum(STATUSES),
  priority: csvEnum(PRIORITIES),
  assignedTo: z.union([z.literal('me'), z.literal('unassigned'), z.coerce.number().int().positive()]).optional(),
  customerId: z.coerce.number().int().positive().optional(),
  categoryId: z.coerce.number().int().positive().optional(),
  dateFrom: isoDate('dateFrom').optional(),
  dateTo: isoDate('dateTo').optional(),
  sort: z
    .enum(['createdAt', '-createdAt', 'preferredDate', '-preferredDate', 'priority', '-priority'])
    .optional()
    .default('-createdAt'),
  page: z.coerce.number().int().min(1).optional().default(1),
  pageSize: z.coerce.number().int().min(1).max(100).optional().default(10),
});

export const activityQuerySchema = z.object({
  entityType: z.enum(['CUSTOMER', 'REQUEST']).optional(),
  actorId: z.coerce.number().int().positive().optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  pageSize: z.coerce.number().int().min(1).max(100).optional().default(25),
});

export const idParam = z.object({ id: id('id') });
