// Creates backend/.env from .env.example with a freshly generated JWT secret.
// Does nothing if .env already exists, so it never overwrites your settings.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const envPath = path.join(root, '.env');
const examplePath = path.join(root, '.env.example');

if (fs.existsSync(envPath)) {
  console.log('.env already exists - leaving it unchanged.');
} else {
  const secret = crypto.randomBytes(48).toString('hex');
  const content = fs
    .readFileSync(examplePath, 'utf8')
    .replace(/^JWT_SECRET=.*$/m, `JWT_SECRET=${secret}`);
  fs.writeFileSync(envPath, content);
  console.log('Created backend/.env with a random JWT_SECRET.');
}
