import { test } from 'node:test';
import assert from 'node:assert/strict';
import { api, customerPayload, makeCustomer, makeRequest } from './helpers.js';

test('creates a customer with addresses and records activity', async () => {
  const res = await api('manager').post('/api/customers').send(customerPayload({ name: 'Alice Doe', email: 'Alice@Example.com' }));
  assert.equal(res.status, 201);
  assert.equal(res.body.email, 'alice@example.com', 'email is normalised to lower case');
  assert.equal(res.body.addresses.length, 1);
  assert.equal(res.body.addresses[0].isPrimary, true);
  const act = await api('manager').get(`/api/customers/${res.body.id}/activity`);
  assert.equal(act.body.data[0].action, 'CUSTOMER_CREATED');
  assert.equal(act.body.data[0].actor.name, 'Mia Manager');
});

test('rejects a duplicate email (case-insensitive) with 409', async () => {
  await makeCustomer({ email: 'dup@example.com' });
  const res = await api('staffA').post('/api/customers').send(customerPayload({ email: 'DUP@example.com' }));
  assert.equal(res.status, 409);
  assert.equal(res.body.error.code, 'DUPLICATE_EMAIL');
  assert.equal(res.body.error.details[0].field, 'email');
});

test('rejects a duplicate email on update too', async () => {
  await makeCustomer({ email: 'taken@example.com' });
  const other = await makeCustomer();
  const res = await api('manager')
    .put(`/api/customers/${other.id}`)
    .send({ name: other.name, email: 'taken@example.com', phone: other.phone });
  assert.equal(res.status, 409);
});

test('rejects missing mandatory fields with per-field details', async () => {
  const res = await api('manager').post('/api/customers').send({ name: '  ', addresses: [{}] });
  assert.equal(res.status, 400);
  const fields = res.body.error.details.map((d) => d.field);
  for (const f of ['name', 'email', 'phone', 'addresses.0.line1', 'addresses.0.city', 'addresses.0.country']) {
    assert.ok(fields.includes(f), `expected error for ${f}, got ${fields}`);
  }
});

test('rejects invalid email/phone formats and missing addresses', async () => {
  const res = await api('manager')
    .post('/api/customers')
    .send({ name: 'X', email: 'not-an-email', phone: 'abc', addresses: [] });
  assert.equal(res.status, 400);
  const fields = res.body.error.details.map((d) => d.field);
  assert.ok(fields.includes('email') && fields.includes('phone') && fields.includes('addresses'));
});

test('search and city filter', async () => {
  await makeCustomer({ name: 'Zebra Search Target', addresses: [{ line1: '1 A', city: 'Jaffna', country: 'LK' }] });
  const byName = await api('manager').get('/api/customers?search=zebra');
  assert.equal(byName.body.total, 1);
  assert.equal(byName.body.data[0].name, 'Zebra Search Target');
  const byCity = await api('manager').get('/api/customers?city=jaffna');
  assert.ok(byCity.body.data.every((c) => c.primaryCity === 'Jaffna'));
  const none = await api('manager').get('/api/customers?search=zebra&city=Colombo');
  assert.equal(none.body.total, 0);
});

test('pagination and validation of query params', async () => {
  const page = await api('manager').get('/api/customers?page=1&pageSize=2');
  assert.equal(page.body.data.length, 2);
  assert.ok(page.body.total >= 2);
  assert.equal((await api('manager').get('/api/customers?pageSize=1000')).status, 400);
});

test('only managers can delete customers, and not while they have requests', async () => {
  const c = await makeCustomer();
  assert.equal((await api('staffA').delete(`/api/customers/${c.id}`)).status, 403);
  assert.equal((await api('manager').delete(`/api/customers/${c.id}`)).status, 204);
  assert.equal((await api('manager').get(`/api/customers/${c.id}`)).status, 404);

  const r = await makeRequest();
  const res = await api('manager').delete(`/api/customers/${r.customer.id}`);
  assert.equal(res.status, 409);
  assert.equal(res.body.error.code, 'CUSTOMER_HAS_REQUESTS');
});

test('address management: add, set primary, cannot delete last or in-use address', async () => {
  const c = await makeCustomer();
  const added = await api('manager')
    .post(`/api/customers/${c.id}/addresses`)
    .send({ label: 'Office', line1: '9 Side Rd', city: 'Kandy', country: 'Sri Lanka', isPrimary: true });
  assert.equal(added.status, 201);
  assert.equal(added.body.addresses.length, 2);
  assert.equal(added.body.addresses.find((a) => a.label === 'Office').isPrimary, true);
  assert.equal(added.body.addresses.filter((a) => a.isPrimary).length, 1);

  const office = added.body.addresses.find((a) => a.label === 'Office');
  const home = added.body.addresses.find((a) => a.label === 'Home');
  const del = await api('manager').delete(`/api/customers/${c.id}/addresses/${office.id}`);
  assert.equal(del.status, 200);
  assert.equal(del.body.addresses[0].isPrimary, true, 'remaining address becomes primary');

  const last = await api('manager').delete(`/api/customers/${c.id}/addresses/${home.id}`);
  assert.equal(last.status, 409);
  assert.equal(last.body.error.code, 'LAST_ADDRESS');
});

test('404 for unknown customer and 400 for non-numeric id', async () => {
  assert.equal((await api('manager').get('/api/customers/99999')).status, 404);
  assert.equal((await api('manager').get('/api/customers/abc')).status, 400);
});
