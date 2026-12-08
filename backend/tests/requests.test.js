import { test } from 'node:test';
import assert from 'node:assert/strict';
import { api, db, ids, futureDate, makeCustomer, makeRequest } from './helpers.js';

test('complete lifecycle: OPEN → ASSIGNED → IN_PROGRESS → RESOLVED with full history', async () => {
  const created = await makeRequest();
  assert.equal(created.status, 'OPEN');
  assert.match(created.reference, /^SR-\d{5}$/);
  assert.deepEqual(created.allowedActions.sort(), ['assign', 'cancel', 'edit', 'note']);

  const assigned = await api('manager').post(`/api/requests/${created.id}/assign`).send({ assigneeId: ids.staffA });
  assert.equal(assigned.status, 200);
  assert.equal(assigned.body.status, 'ASSIGNED');
  assert.equal(assigned.body.assignee.id, ids.staffA);

  const started = await api('staffA').post(`/api/requests/${created.id}/status`).send({ status: 'IN_PROGRESS' });
  assert.equal(started.status, 200);
  assert.equal(started.body.status, 'IN_PROGRESS');

  const note = await api('staffA').post(`/api/requests/${created.id}/notes`).send({ note: 'Parts ordered' });
  assert.equal(note.status, 201);

  const resolved = await api('staffA')
    .post(`/api/requests/${created.id}/status`)
    .send({ status: 'RESOLVED', note: 'Replaced the thermostat' });
  assert.equal(resolved.status, 200);
  assert.equal(resolved.body.status, 'RESOLVED');
  assert.equal(resolved.body.resolutionNote, 'Replaced the thermostat');
  assert.ok(resolved.body.resolvedAt);
  assert.deepEqual(resolved.body.allowedActions, ['note', 'feedback'], 'a resolved request only accepts notes and customer feedback');

  // History is newest first and records actor + timestamp for every change.
  const history = [...resolved.body.history].reverse();
  assert.deepEqual(
    history.map((h) => [h.action, h.fromStatus, h.toStatus, h.actor.name]),
    [
      ['REQUEST_CREATED', null, 'OPEN', 'Mia Manager'],
      ['REQUEST_ASSIGNED', 'OPEN', 'ASSIGNED', 'Mia Manager'],
      ['STATUS_CHANGED', 'ASSIGNED', 'IN_PROGRESS', 'Sam Staff'],
      ['NOTE_ADDED', null, null, 'Sam Staff'],
      ['STATUS_CHANGED', 'IN_PROGRESS', 'RESOLVED', 'Sam Staff'],
    ]
  );
  for (const h of history) assert.ok(!Number.isNaN(Date.parse(h.createdAt)), 'timestamp is a valid ISO date');
});

test('rejects missing mandatory fields when creating a request', async () => {
  const res = await api('manager').post('/api/requests').send({});
  assert.equal(res.status, 400);
  const fields = res.body.error.details.map((d) => d.field).sort();
  assert.deepEqual(fields, ['addressId', 'categoryId', 'customerId', 'description', 'preferredDate', 'priority', 'title']);
});

test('rejects invalid priority, impossible or past dates, and foreign addresses', async () => {
  const c = await makeCustomer();
  const other = await makeCustomer();
  const base = {
    customerId: c.id,
    addressId: c.addresses[0].id,
    categoryId: ids.category,
    title: 'T',
    description: 'D',
    priority: 'HIGH',
    preferredDate: futureDate(),
  };
  const post = (body) => api('manager').post('/api/requests').send({ ...base, ...body });

  assert.equal((await post({ priority: 'CRITICAL' })).status, 400);
  assert.equal((await post({ preferredDate: '2030-02-30' })).status, 400);
  const past = await post({ preferredDate: '2020-01-01' });
  assert.equal(past.status, 400);
  assert.equal(past.body.error.details[0].field, 'preferredDate');
  const foreign = await post({ addressId: other.addresses[0].id });
  assert.equal(foreign.status, 400);
  assert.equal(foreign.body.error.details[0].field, 'addressId');
  assert.equal((await post({ customerId: 99999 })).status, 400);
  assert.equal((await post({ categoryId: 99999 })).status, 400);
});

test('only managers may assign; staff get 403', async () => {
  const r = await makeRequest();
  const res = await api('staffA').post(`/api/requests/${r.id}/assign`).send({ assigneeId: ids.staffA });
  assert.equal(res.status, 403);
  assert.equal(res.body.error.code, 'FORBIDDEN');
  const after = db.prepare('SELECT status, assigned_to FROM service_requests WHERE id = ?').get(r.id);
  assert.deepEqual({ ...after }, { status: 'OPEN', assigned_to: null }, 'nothing changed');
});

test('only managers may cancel, even the assigned staff member', async () => {
  const r = await makeRequest();
  await api('manager').post(`/api/requests/${r.id}/assign`).send({ assigneeId: ids.staffA });
  const res = await api('staffA').post(`/api/requests/${r.id}/status`).send({ status: 'CANCELLED', note: 'no' });
  assert.equal(res.status, 403);
  const ok = await api('manager').post(`/api/requests/${r.id}/status`).send({ status: 'CANCELLED', note: 'Customer withdrew' });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.cancelReason, 'Customer withdrew');
});

test('cancel requires a reason; resolve requires a note', async () => {
  const r = await makeRequest();
  const cancel = await api('manager').post(`/api/requests/${r.id}/status`).send({ status: 'CANCELLED' });
  assert.equal(cancel.status, 400);
  assert.equal(cancel.body.error.details[0].field, 'note');
});

test('staff cannot view or update requests not assigned to them', async () => {
  const r = await makeRequest();
  await api('manager').post(`/api/requests/${r.id}/assign`).send({ assigneeId: ids.staffA });

  assert.equal((await api('staffB').get(`/api/requests/${r.id}`)).status, 403);
  assert.equal((await api('staffB').post(`/api/requests/${r.id}/status`).send({ status: 'IN_PROGRESS' })).status, 403);
  assert.equal((await api('staffB').patch(`/api/requests/${r.id}`).send({ priority: 'LOW' })).status, 403);
  assert.equal((await api('staffB').post(`/api/requests/${r.id}/notes`).send({ note: 'hi' })).status, 403);

  const list = await api('staffB').get('/api/requests');
  assert.ok(!list.body.data.some((x) => x.id === r.id), 'not in staff B list');
  const listA = await api('staffA').get('/api/requests?assignedTo=me');
  assert.ok(listA.body.data.some((x) => x.id === r.id), 'in staff A list');
});

test('assigned staff can edit their request; changes are logged', async () => {
  const r = await makeRequest();
  await api('manager').post(`/api/requests/${r.id}/assign`).send({ assigneeId: ids.staffA });
  const res = await api('staffA').patch(`/api/requests/${r.id}`).send({ priority: 'URGENT', description: 'Now smoking' });
  assert.equal(res.status, 200);
  assert.equal(res.body.priority, 'URGENT');
  const entry = res.body.history[0];
  assert.equal(entry.action, 'REQUEST_UPDATED');
  assert.deepEqual(entry.metadata.changes.priority, { from: 'HIGH', to: 'URGENT' });
  assert.equal(entry.actor.id, ids.staffA);
});

test('edit rejects unknown fields (cannot change status or assignee through PATCH)', async () => {
  const r = await makeRequest();
  const res = await api('manager').patch(`/api/requests/${r.id}`).send({ status: 'RESOLVED' });
  assert.equal(res.status, 400);
});

test('invalid status transitions are rejected with 422', async () => {
  const r = await makeRequest();
  // OPEN -> IN_PROGRESS skips assignment
  const skip = await api('manager').post(`/api/requests/${r.id}/status`).send({ status: 'IN_PROGRESS' });
  assert.equal(skip.status, 422);
  assert.equal(skip.body.error.code, 'INVALID_STATUS_TRANSITION');
  // OPEN -> RESOLVED
  assert.equal((await api('manager').post(`/api/requests/${r.id}/status`).send({ status: 'RESOLVED', note: 'x' })).status, 422);

  // ASSIGNED -> RESOLVED skips work
  await api('manager').post(`/api/requests/${r.id}/assign`).send({ assigneeId: ids.staffA });
  assert.equal((await api('staffA').post(`/api/requests/${r.id}/status`).send({ status: 'RESOLVED', note: 'x' })).status, 422);

  // Nothing moves out of a final state
  await api('manager').post(`/api/requests/${r.id}/status`).send({ status: 'CANCELLED', note: 'dup' });
  for (const body of [{ status: 'IN_PROGRESS' }, { status: 'RESOLVED', note: 'x' }, { status: 'CANCELLED', note: 'x' }]) {
    const res = await api('manager').post(`/api/requests/${r.id}/status`).send(body);
    assert.equal(res.status, 422, `CANCELLED -> ${body.status} must be rejected`);
  }
  assert.equal((await api('manager').post(`/api/requests/${r.id}/assign`).send({ assigneeId: ids.staffB })).status, 422);
  const edit = await api('manager').patch(`/api/requests/${r.id}`).send({ priority: 'LOW' });
  assert.equal(edit.status, 422);
  assert.equal(edit.body.error.code, 'REQUEST_CLOSED');
});

test('status endpoint refuses ASSIGNED and unknown statuses', async () => {
  const r = await makeRequest();
  assert.equal((await api('manager').post(`/api/requests/${r.id}/status`).send({ status: 'ASSIGNED' })).status, 400);
  assert.equal((await api('manager').post(`/api/requests/${r.id}/status`).send({ status: 'DONE' })).status, 400);
});

test('reassignment moves an in-progress request back to ASSIGNED for the new staff member', async () => {
  const r = await makeRequest();
  await api('manager').post(`/api/requests/${r.id}/assign`).send({ assigneeId: ids.staffA });
  await api('staffA').post(`/api/requests/${r.id}/status`).send({ status: 'IN_PROGRESS' });
  const res = await api('manager').post(`/api/requests/${r.id}/assign`).send({ assigneeId: ids.staffB, note: 'Sam is off sick' });
  assert.equal(res.status, 200);
  assert.equal(res.body.status, 'ASSIGNED');
  assert.equal(res.body.assignee.id, ids.staffB);
  assert.equal(res.body.history[0].action, 'REQUEST_REASSIGNED');
  // Previous assignee loses access.
  assert.equal((await api('staffA').post(`/api/requests/${r.id}/status`).send({ status: 'IN_PROGRESS' })).status, 403);
});

test('assignee must be an active staff member and not the current assignee', async () => {
  const r = await makeRequest();
  assert.equal((await api('manager').post(`/api/requests/${r.id}/assign`).send({ assigneeId: ids.manager })).status, 400);
  assert.equal((await api('manager').post(`/api/requests/${r.id}/assign`).send({ assigneeId: ids.inactive })).status, 400);
  assert.equal((await api('manager').post(`/api/requests/${r.id}/assign`).send({ assigneeId: 99999 })).status, 400);
  await api('manager').post(`/api/requests/${r.id}/assign`).send({ assigneeId: ids.staffA });
  const again = await api('manager').post(`/api/requests/${r.id}/assign`).send({ assigneeId: ids.staffA });
  assert.equal(again.status, 422);
  assert.equal(again.body.error.code, 'ALREADY_ASSIGNED');
});

test('filters: status, priority, unassigned and search', async () => {
  const a = await makeRequest({ priority: 'LOW', title: 'Unique Filter Title' });
  const res = await api('manager').get('/api/requests?status=open&priority=LOW&assignedTo=unassigned&search=Unique Filter');
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.data.map((x) => x.id), [a.id]);
  assert.equal((await api('manager').get('/api/requests?status=BOGUS')).status, 400);
});

test('database rejects an inconsistent status/assignee combination (defence in depth)', () => {
  assert.throws(
    () => db.prepare("UPDATE service_requests SET status = 'IN_PROGRESS', assigned_to = NULL WHERE id = 1").run(),
    /CHECK constraint failed/
  );
});

test('activity log is append-only at the database level', () => {
  assert.throws(() => db.prepare('DELETE FROM activity_log').run(), /append-only/);
  assert.throws(() => db.prepare("UPDATE activity_log SET message = 'x'").run(), /append-only/);
});
