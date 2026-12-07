import { badRequest } from './errors.js';

/** Parses input with a zod schema, turning failures into a 400 with per-field messages. */
export function parse(schema, input) {
  const result = schema.safeParse(input ?? {});
  if (result.success) return result.data;
  const details = result.error.issues.map((issue) => ({
    field: issue.path.join('.') || '(body)',
    message: issue.message,
  }));
  throw badRequest('Some fields are missing or invalid', details);
}

/** Converts undefined values to null so node:sqlite accepts them. */
export const nn = (v) => (v === undefined ? null : v);
