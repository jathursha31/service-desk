import { test } from 'node:test';
import assert from 'node:assert/strict';
import { api, ids, makeRequest } from './helpers.js';

test('dashboard counts by status and priority, scoped by role', async () => {
  const r1 = await makeRequest({ priority: 'URGENT' });
  const r2 = await makeRequest({ priority: 'LOW' });
  await makeRequest({ priority: 'LOW' });
  await api('manager').post(`/api/requests/${r1.id}/assign`).send({ assigneeId: ids.staffA });
  await api('staffA').post(`/api/requests/${r1.id}/status`).send({ status: 'IN_PROGRESS' });
  await api('manager').post(`/api/requests/${r2.id}/status`).send({ status: 'CANCELLED', note: 'dup' });

  const m = await api('manager').get('/api/dashboard');
  assert.equal(m.status, 200);
  assert.deepEqual(m.body.byStatus, { OPEN: 1, ASSIGNED: 0, IN_PROGRESS: 1, RESOLVED: 0, CANCELLED: 1 });
  assert.deepEqual(m.body.byPriority, { LOW: 2, MEDIUM: 0, HIGH: 0, URGENT: 1 });
  assert.deepEqual(m.body.activeByPriority, { LOW: 1, MEDIUM: 0, HIGH: 0, URGENT: 1 });
  assert.equal(m.body.matrix.IN_PROGRESS.URGENT, 1);
  assert.equal(m.body.totals.requests, 3);
  assert.equal(m.body.totals.active, 2);
  assert.equal(m.body.totals.customers, 3);
  assert.ok(m.body.workload.find((w) => w.id === ids.staffA).inProgress === 1);
  assert.ok(m.body.recentActivity.length > 0);

  // Staff see only their own work and no company-wide figures.
  const s = await api('staffA').get('/api/dashboard');
  assert.equal(s.body.totals.requests, 1);
  assert.equal(s.body.byStatus.IN_PROGRESS, 1);
  assert.equal(s.body.totals.customers, undefined);
  assert.equal(s.body.workload, undefined);

  const b = await api('staffB').get('/api/dashboard');
  assert.equal(b.body.totals.requests, 0);
});

test('activity feed: managers see all, staff only their own', async () => {
  const all = await api('manager').get('/api/activity?pageSize=100');
  const mine = await api('staffB').get('/api/activity?pageSize=100');
  assert.ok(all.body.total > 0);
  assert.equal(mine.body.total, 0);
  const staffA = await api('staffA').get('/api/activity?pageSize=100');
  assert.ok(staffA.body.data.every((a) => a.entityType === 'REQUEST'));
});
