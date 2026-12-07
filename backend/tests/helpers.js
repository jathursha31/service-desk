// Shared test setup: an in-memory database with a few users and a category.
// Each test file runs in its own process (node --test), so each gets a fresh database.
process.env.NODE_ENV = 'test';
process.env.DB_PATH = ':memory:';

const bcrypt = (await import('bcryptjs')).default;
const request = (await import('supertest')).default;
const { createApp } = await import('../src/app.js');
const { db } = await import('../src/db/index.js');

export const app = createApp();
export { db };

const hash = bcrypt.hashSync('Passw0rd!', 4);
const addUser = (name, email, role, active = 1) =>
  Number(
    db
      .prepare('INSERT INTO users (name, email, password_hash, role, is_active) VALUES (?, ?, ?, ?, ?)')
      .run(name, email, hash, role, active).lastInsertRowid
  );

export const ids = {
  manager: addUser('Mia Manager', 'manager@test.local', 'MANAGER'),
  staffA: addUser('Sam Staff', 'sam@test.local', 'STAFF'),
  staffB: addUser('Tara Staff', 'tara@test.local', 'STAFF'),
  inactive: addUser('Ina Inactive', 'ina@test.local', 'STAFF', 0),
  category: Number(db.prepare("INSERT INTO categories (name) VALUES ('Repair')").run().lastInsertRowid),
};

export async function login(email) {
  const res = await request(app).post('/api/auth/login').send({ email, password: 'Passw0rd!' });
  if (res.status !== 200) throw new Error(`login failed for ${email}: ${res.status}`);
  return res.body.token;
}

export const tokens = {
  manager: await login('manager@test.local'),
  staffA: await login('sam@test.local'),
  staffB: await login('tara@test.local'),
};

/** supertest agent bound to a role's token: api('manager').get('/api/...') */
export function api(role) {
  const agent = request(app);
  const withAuth = (method) => (url) => agent[method](url).set('Authorization', `Bearer ${tokens[role]}`);
  return { get: withAuth('get'), post: withAuth('post'), put: withAuth('put'), patch: withAuth('patch'), delete: withAuth('delete') };
}

export const anon = () => request(app);

export const futureDate = (days = 3) => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);

let seq = 0;
export function customerPayload(overrides = {}) {
  seq += 1;
  return {
    name: `Customer ${seq}`,
    email: `customer${seq}@example.com`,
    phone: '+94 77 000 0000',
    addresses: [{ label: 'Home', line1: `${seq} Main St`, city: 'Colombo', country: 'Sri Lanka' }],
    ...overrides,
  };
}

export async function makeCustomer(overrides) {
  const res = await api('manager').post('/api/customers').send(customerPayload(overrides));
  if (res.status !== 201) throw new Error(`customer create failed: ${JSON.stringify(res.body)}`);
  return res.body;
}

export async function makeRequest(overrides = {}, role = 'manager') {
  const customer = await makeCustomer();
  const res = await api(role)
    .post('/api/requests')
    .send({
      customerId: customer.id,
      addressId: customer.addresses[0].id,
      categoryId: ids.category,
      title: 'Broken heater',
      description: 'Heater makes a loud noise',
      priority: 'HIGH',
      preferredDate: futureDate(),
      ...overrides,
    });
  if (res.status !== 201) throw new Error(`request create failed: ${JSON.stringify(res.body)}`);
  return res.body;
}
