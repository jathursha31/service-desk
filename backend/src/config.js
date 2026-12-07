import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const backendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
dotenv.config({ path: path.join(backendRoot, '.env'), quiet: true });
const env = process.env.NODE_ENV || 'development';

function resolveDbPath(value) {
  if (!value) return path.join(backendRoot, 'data', 'servicedesk.db');
  if (value === ':memory:') return value;
  return path.isAbsolute(value) ? value : path.join(backendRoot, value);
}

const jwtSecret = process.env.JWT_SECRET || (env === 'test' ? 'test-secret-test-secret-test-secret-123' : '');

if (!jwtSecret || jwtSecret.length < 32 || jwtSecret.startsWith('change-me')) {
  // Fail fast instead of running with a weak or default secret.
  console.error(
    '\nJWT_SECRET is missing, shorter than 32 characters, or still the example value.\n' +
      'Run `npm run setup` in the backend folder (creates .env with a random secret), or edit backend/.env.\n'
  );
  process.exit(1);
}

export const config = {
  env,
  port: Number(process.env.PORT) || 4000,
  jwtSecret,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '8h',
  dbPath: resolveDbPath(process.env.DB_PATH),
  corsOrigin: (process.env.CORS_ORIGIN || 'http://localhost:5174').split(',').map((s) => s.trim()),
  backendRoot,
};
