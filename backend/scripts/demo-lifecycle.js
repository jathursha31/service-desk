// Walks through a complete request lifecycle and the main rejection cases
// against a RUNNING API, printing each step. Useful for a live demonstration.
//
//   npm run demo            (API must be running on API_URL, default http://localhost:4000)
//
// Uses the seeded demo accounts, so run `npm run seed` first.
const API = (process.env.API_URL || 'http://localhost:4000') + '/api';

const c = { green: '\x1b[32m', red: '\x1b[31m', dim: '\x1b[2m', bold: '\x1b[1m', reset: '\x1b[0m' };
let failures = 0;

async function call(token, method, path, body) {
  const res = await fetch(API + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = res.status === 204 ? null : await res.json();
  return { status: res.status, data };
}

async function step(title, expected, fn) {
  const { status, data } = await fn();
  const ok = status === expected;
  if (!ok) failures++;
  const summary = data?.error ? `${data.error.code}: ${data.error.message}` : data?.status ? `status=${data.status}` : '';
  console.log(`${ok ? c.green + '✔' : c.red + '✘'}${c.reset} ${title} ${c.dim}→ HTTP ${status} (expected ${expected}) ${summary}${c.reset}`);
  return data;
}

const login = async (email, password) => (await call(null, 'POST', '/auth/login', { email, password })).data.token;

console.log(`${c.bold}Service Desk — lifecycle demo against ${API}${c.reset}\n`);

const manager = await login('manager@demo.test', 'Manager@123');
const staff = await login('staff@demo.test', 'Staff@123');
const staff2 = await login('staff2@demo.test', 'Staff@123');
const me = (await call(staff, 'GET', '/auth/me')).data.user;
const preferredDate = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
const unique = Date.now();

console.log(`${c.bold}1. Customer rules${c.reset}`);
await step('Reject customer with missing mandatory fields', 400, () => call(manager, 'POST', '/customers', { name: '' }));
await step('Reject duplicate customer email (kamal.w@example.com exists)', 409, () =>
  call(manager, 'POST', '/customers', {
    name: 'Copy Cat', email: 'KAMAL.W@example.com', phone: '+94 77 000 0000',
    addresses: [{ line1: '1 Road', city: 'Colombo', country: 'Sri Lanka' }],
  })
);
const customer = await step('Create a new customer', 201, () =>
  call(manager, 'POST', '/customers', {
    name: 'Demo Customer', email: `demo.${unique}@example.com`, phone: '+94 77 555 0000',
    addresses: [{ label: 'Home', line1: '7 Demo Lane', city: 'Colombo', country: 'Sri Lanka' }],
  })
);

console.log(`\n${c.bold}2. Request lifecycle${c.reset}`);
await step('Reject request with missing fields', 400, () => call(manager, 'POST', '/requests', { customerId: customer.id }));
const categories = (await call(manager, 'GET', '/meta')).data.categories;
const req = await step('Create request (OPEN)', 201, () =>
  call(manager, 'POST', '/requests', {
    customerId: customer.id, addressId: customer.addresses[0].id, categoryId: categories[0].id,
    title: 'Demo: router keeps disconnecting', description: 'Customer reports drops every hour.',
    priority: 'HIGH', preferredDate,
  })
);
console.log(`  ${c.dim}reference ${req.reference}${c.reset}`);
await step('Reject OPEN → IN_PROGRESS (must be assigned first)', 422, () =>
  call(manager, 'POST', `/requests/${req.id}/status`, { status: 'IN_PROGRESS' })
);
await step(`Manager assigns to ${me.name} (ASSIGNED)`, 200, () => call(manager, 'POST', `/requests/${req.id}/assign`, { assigneeId: me.id }));
const staff2Id = (await call(manager, 'GET', '/users?role=STAFF')).data.data.find((u) => u.email === 'staff2@demo.test').id;
await step('Assigned staff cannot reassign it (manager only)', 403, () =>
  call(staff, 'POST', `/requests/${req.id}/assign`, { assigneeId: staff2Id })
);
await step('Another staff member cannot view it', 403, () => call(staff2, 'GET', `/requests/${req.id}`));
await step('Another staff member cannot update it', 403, () => call(staff2, 'POST', `/requests/${req.id}/status`, { status: 'IN_PROGRESS' }));
await step('Reject ASSIGNED → RESOLVED (work not started)', 422, () =>
  call(staff, 'POST', `/requests/${req.id}/status`, { status: 'RESOLVED', note: 'done' })
);
await step('Assigned staff starts work (IN_PROGRESS)', 200, () => call(staff, 'POST', `/requests/${req.id}/status`, { status: 'IN_PROGRESS' }));
await step('Assigned staff adds a note', 201, () => call(staff, 'POST', `/requests/${req.id}/notes`, { note: 'Replaced the router power supply.' }));
await step('Staff cannot cancel (manager only)', 403, () => call(staff, 'POST', `/requests/${req.id}/status`, { status: 'CANCELLED', note: 'x' }));
await step('Reject resolve without a resolution note', 400, () => call(staff, 'POST', `/requests/${req.id}/status`, { status: 'RESOLVED' }));
await step('Assigned staff resolves (RESOLVED)', 200, () =>
  call(staff, 'POST', `/requests/${req.id}/status`, { status: 'RESOLVED', note: 'Stable for 2 hours after PSU swap.' })
);
await step('Reject RESOLVED → CANCELLED (final state)', 422, () =>
  call(manager, 'POST', `/requests/${req.id}/status`, { status: 'CANCELLED', note: 'too late' })
);
await step('Reject edits on a resolved request', 422, () => call(manager, 'PATCH', `/requests/${req.id}`, { priority: 'LOW' }));

console.log(`\n${c.bold}3. Authentication${c.reset}`);
await step('Reject request without a token', 401, () => call(null, 'GET', '/requests'));
await step('Reject a tampered token', 401, () => call(manager.slice(0, -2) + 'xx', 'GET', '/requests'));
await step('Reject wrong password', 401, () => call(null, 'POST', '/auth/login', { email: 'manager@demo.test', password: 'wrong' }));
await step('Reject inactive account', 401, () => call(null, 'POST', '/auth/login', { email: 'inactive@demo.test', password: 'Staff@123' }));
await step('Staff cannot delete customers', 403, () => call(staff, 'DELETE', `/customers/${customer.id}`));

console.log(`\n${c.bold}4. Activity history for ${req.reference}${c.reset} (newest first)`);
const detail = (await call(manager, 'GET', `/requests/${req.id}`)).data;
for (const h of detail.history) {
  const move = h.fromStatus || h.toStatus ? ` [${h.fromStatus ?? '—'} → ${h.toStatus ?? '—'}]` : '';
  console.log(`  ${h.createdAt}  ${h.actor.name.padEnd(16)} ${h.action}${move}  ${c.dim}${h.message}${c.reset}`);
}

console.log(failures ? `\n${c.red}${failures} step(s) did not behave as expected.${c.reset}` : `\n${c.green}All steps behaved as expected.${c.reset}`);
process.exit(failures ? 1 : 0);
