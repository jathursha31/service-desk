import { test } from 'node:test';
import assert from 'node:assert/strict';
import { api, db, ids, makeRequest } from './helpers.js';
import { SLA_HOURS, slaFor } from '../src/domain/sla.js';

const HOUR = 3600 * 1000;
const iso = (ms) => new Date(ms).toISOString();

test('SLA rules: on track, at risk, breached, met, missed, cancelled', () => {
  const now = Date.parse('2026-12-07T12:00:00Z');
  const created = (hoursAgo) => iso(now - hoursAgo * HOUR);
  assert.equal(slaFor({ priority: 'URGENT', status: 'OPEN', createdAt: created(1) }, now).state, 'ON_TRACK');
  assert.equal(slaFor({ priority: 'URGENT', status: 'ASSIGNED', createdAt: created(19) }, now).state, 'AT_RISK', 'under 25% of 24h left');
  const late = slaFor({ priority: 'URGENT', status: 'IN_PROGRESS', createdAt: created(30) }, now);
  assert.equal(late.state, 'BREACHED');
  assert.equal(late.remainingHours, -6);
  assert.equal(slaFor({ priority: 'HIGH', status: 'RESOLVED', createdAt: created(50), resolvedAt: created(10) }, now).state, 'MET');
  assert.equal(slaFor({ priority: 'HIGH', status: 'RESOLVED', createdAt: created(60), resolvedAt: created(1) }, now).state, 'MISSED');
  assert.equal(slaFor({ priority: 'LOW', status: 'CANCELLED', createdAt: created(1) }, now), null);
  assert.deepEqual(SLA_HOURS, { URGENT: 24, HIGH: 48, MEDIUM: 120, LOW: 240 });
});

test('request DTO carries its SLA', async () => {
  const r = await makeRequest({ priority: 'URGENT' });
  assert.equal(r.sla.state, 'ON_TRACK');
  assert.equal(r.sla.targetHours, 24);
  assert.ok(Date.parse(r.sla.dueAt) > Date.now());
});

async function resolvedRequest(assignee = 'staffA') {
  const r = await makeRequest();
  await api('manager').post(`/api/requests/${r.id}/assign`).send({ assigneeId: ids[assignee] });
  await api(assignee).post(`/api/requests/${r.id}/status`).send({ status: 'IN_PROGRESS' });
  await api(assignee).post(`/api/requests/${r.id}/status`).send({ status: 'RESOLVED', note: 'Done' });
  return r;
}

test('feedback: recorded once on a resolved request, with history', async () => {
  const r = await resolvedRequest();
  const res = await api('staffA').post(`/api/requests/${r.id}/feedback`).send({ rating: 4, comment: 'Friendly and quick' });
  assert.equal(res.status, 201);
  assert.equal(res.body.feedback.rating, 4);
  assert.equal(res.body.feedback.comment, 'Friendly and quick');
  assert.equal(res.body.feedback.recordedBy.name, 'Sam Staff');
  assert.ok(!res.body.allowedActions.includes('feedback'));
  assert.equal(res.body.history[0].action, 'FEEDBACK_RECORDED');
  assert.equal(res.body.history[0].metadata.rating, 4);

  const again = await api('manager').post(`/api/requests/${r.id}/feedback`).send({ rating: 1 });
  assert.equal(again.status, 409);
  assert.equal(again.body.error.code, 'FEEDBACK_EXISTS');
});

test('feedback: validation, state and permission rules', async () => {
  const open = await makeRequest();
  const notResolved = await api('manager').post(`/api/requests/${open.id}/feedback`).send({ rating: 5 });
  assert.equal(notResolved.status, 422);

  const r = await resolvedRequest('staffA');
  for (const bad of [{}, { rating: 0 }, { rating: 6 }, { rating: 3.5 }, { rating: 'great' }]) {
    const res = await api('manager').post(`/api/requests/${r.id}/feedback`).send(bad);
    assert.equal(res.status, 400, JSON.stringify(bad));
    assert.equal(res.body.error.details[0].field, 'rating');
  }
  const otherStaff = await api('staffB').post(`/api/requests/${r.id}/feedback`).send({ rating: 5 });
  assert.equal(otherStaff.status, 403);

  // Database guard: a rating cannot be overwritten even bypassing the API.
  await api('manager').post(`/api/requests/${r.id}/feedback`).send({ rating: 5 });
  assert.throws(() => db.prepare('UPDATE service_requests SET satisfaction_rating = 1 WHERE id = ?').run(r.id), /only be recorded once/);
});

test('analytics: totals, SLA compliance, ratings and team (manager only)', async () => {
  const r = await resolvedRequest('staffB');
  await api('manager').post(`/api/requests/${r.id}/feedback`).send({ rating: 5, comment: 'Excellent' });

  const res = await api('manager').get('/api/analytics?days=30');
  assert.equal(res.status, 200);
  assert.ok(res.body.totals.resolved >= 1);
  assert.equal(res.body.totals.slaCompliance, 100, 'resolved within minutes, so every SLA was met');
  assert.equal(res.body.trend.length, 30);
  assert.ok(res.body.satisfaction.distribution[5] >= 1);
  assert.ok(res.body.recentFeedback.some((f) => f.comment === 'Excellent'));
  const tara = res.body.team.find((t) => t.name === 'Tara Staff');
  assert.ok(tara.resolved >= 1);
  assert.equal(tara.avgRating, 5);

  const staff = await api('staffA').get('/api/analytics');
  assert.equal(staff.status, 200);
  assert.equal(staff.body.team, undefined, 'staff do not see the team breakdown');
  assert.ok(!staff.body.recentFeedback.some((f) => f.id === r.id), "staff do not see other technicians' feedback");

  assert.equal((await api('manager').get('/api/analytics?days=12')).status, 400);
});

test('dashboard reports open requests past their SLA', async () => {
  const r = await makeRequest({ priority: 'URGENT' });
  db.prepare('UPDATE service_requests SET created_at = ? WHERE id = ?').run(iso(Date.now() - 30 * HOUR), r.id);
  const res = await api('manager').get('/api/dashboard');
  assert.ok(res.body.totals.slaBreached >= 1);
});
