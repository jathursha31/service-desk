import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { db } from '../db/index.js';
import { forbidden, unauthorized } from '../utils/errors.js';

export function signToken(user) {
  return jwt.sign({ sub: String(user.id), role: user.role }, config.jwtSecret, {
    expiresIn: config.jwtExpiresIn,
    algorithm: 'HS256',
  });
}

const findUser = db.prepare('SELECT id, name, email, role, is_active FROM users WHERE id = ?');

/**
 * Requires a valid "Authorization: Bearer <token>" header.
 * The user is re-loaded from the database on every request, so a deactivated
 * account or a role change takes effect immediately.
 */
export function authenticate(req, _res, next) {
  const header = req.get('authorization') || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) return next(unauthorized());

  let payload;
  try {
    payload = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] });
  } catch (err) {
    return next(unauthorized(err.name === 'TokenExpiredError' ? 'Session expired, please log in again' : 'Invalid token'));
  }

  const user = findUser.get(Number(payload.sub));
  if (!user || !user.is_active) return next(unauthorized('Account not found or disabled'));
  req.user = { id: user.id, name: user.name, email: user.email, role: user.role };
  next();
}

/** Allows the request only for the given roles. Must run after authenticate. */
export const requireRole =
  (...roles) =>
  (req, _res, next) =>
    roles.includes(req.user?.role) ? next() : next(forbidden(`Only ${roles.join(' or ').toLowerCase()}s can do this`));
