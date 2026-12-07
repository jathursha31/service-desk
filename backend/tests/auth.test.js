import { test } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import { anon, api, ids } from './helpers.js';

test('login succeeds with correct credentials and returns user without password', async () => {
  const res = await anon().post('/api/auth/login').send({ email: 'MANAGER@test.local', password: 'Passw0rd!' });
  assert.equal(res.status, 200);
  assert.ok(res.body.token);
  assert.deepEqual(res.body.user, { id: ids.manager, name: 'Mia Manager', email: 'manager@test.local', role: 'MANAGER' });
});

test('login rejects wrong password and unknown email with the same message', async () => {
  const wrong = await anon().post('/api/auth/login').send({ email: 'manager@test.local', password: 'nope' });
  const unknown = await anon().post('/api/auth/login').send({ email: 'ghost@test.local', password: 'nope' });
  assert.equal(wrong.status, 401);
  assert.equal(unknown.status, 401);
  assert.equal(wrong.body.error.message, unknown.body.error.message);
});

test('login rejects inactive accounts', async () => {
  const res = await anon().post('/api/auth/login').send({ email: 'ina@test.local', password: 'Passw0rd!' });
  assert.equal(res.status, 401);
});

test('login validates missing fields', async () => {
  const res = await anon().post('/api/auth/login').send({});
  assert.equal(res.status, 400);
  assert.equal(res.body.error.code, 'VALIDATION_ERROR');
  assert.deepEqual(res.body.error.details.map((d) => d.field).sort(), ['email', 'password']);
});

test('protected endpoints reject missing, malformed and forged tokens', async () => {
  assert.equal((await anon().get('/api/customers')).status, 401);
  assert.equal((await anon().get('/api/customers').set('Authorization', 'Bearer garbage')).status, 401);
  const forged = jwt.sign({ sub: String(ids.manager), role: 'MANAGER' }, 'some-other-secret-that-is-long-enough!!');
  const res = await anon().get('/api/customers').set('Authorization', `Bearer ${forged}`);
  assert.equal(res.status, 401);
  assert.equal(res.body.error.code, 'UNAUTHENTICATED');
});

test('a token stops working once the account is deactivated', async () => {
  const { db, login } = await import('./helpers.js');
  db.prepare("INSERT INTO users (name, email, password_hash, role) SELECT 'Temp', 'temp@test.local', password_hash, 'STAFF' FROM users WHERE id = ?").run(ids.staffA);
  const token = await login('temp@test.local');
  assert.equal((await anon().get('/api/auth/me').set('Authorization', `Bearer ${token}`)).status, 200);
  db.prepare("UPDATE users SET is_active = 0 WHERE email = 'temp@test.local'").run();
  assert.equal((await anon().get('/api/auth/me').set('Authorization', `Bearer ${token}`)).status, 401);
});

test('GET /auth/me returns the current user', async () => {
  const res = await api('staffA').get('/api/auth/me');
  assert.equal(res.status, 200);
  assert.equal(res.body.user.role, 'STAFF');
});

test('staff cannot list users (manager-only endpoint)', async () => {
  assert.equal((await api('staffA').get('/api/users')).status, 403);
  assert.equal((await api('manager').get('/api/users?role=STAFF')).status, 200);
});

test('unknown routes return JSON 404 and bad JSON returns 400', async () => {
  const nf = await api('manager').get('/api/nope');
  assert.equal(nf.status, 404);
  assert.equal(nf.body.error.code, 'NOT_FOUND');
  const bad = await api('manager').post('/api/customers').set('Content-Type', 'application/json').send('{"name":');
  assert.equal(bad.status, 400);
  assert.equal(bad.body.error.code, 'INVALID_JSON');
});
