import { test } from 'node:test';
import assert from 'node:assert/strict';
import { anon, api, ids, futureDate, makeRequest } from './helpers.js';

test('appointment date range filter (used by the calendar)', async () => {
  const near = await makeRequest({ preferredDate: futureDate(2) });
  const far = await makeRequest({ preferredDate: futureDate(40) });
  const res = await api('manager').get(`/api/requests?dateFrom=${futureDate(1)}&dateTo=${futureDate(10)}&pageSize=100`);
  assert.equal(res.status, 200);
  const got = res.body.data.map((r) => r.id);
  assert.ok(got.includes(near.id));
  assert.ok(!got.includes(far.id));

  const bad = await api('manager').get('/api/requests?dateFrom=2026-13-40');
  assert.equal(bad.status, 400);
});

test('CSV export: managers get every request, with escaping and formula protection', async () => {
  const r = await makeRequest({ title: '=HYPERLINK("x") , "quoted"' });
  const res = await api('manager').get('/api/requests/export.csv');
  assert.equal(res.status, 200);
  assert.match(res.headers['content-type'], /text\/csv/);
  assert.match(res.headers['content-disposition'], /attachment; filename="service-requests-/);
  const text = res.text.replace(/^﻿/, '');
  const [header, ...rows] = text.split('\r\n');
  assert.ok(header.startsWith('Reference,Title,Status,Priority'));
  const row = rows.find((l) => l.startsWith(r.reference));
  assert.ok(row, 'created request is in the export');
  assert.ok(row.includes(`"'=HYPERLINK(""x"") , ""quoted"""`), 'formula prefixed and quotes escaped');
});

test('CSV export respects staff visibility and filters', async () => {
  const mine = await makeRequest();
  await api('manager').post(`/api/requests/${mine.id}/assign`).send({ assigneeId: ids.staffA });
  const other = await makeRequest();
  await api('manager').post(`/api/requests/${other.id}/assign`).send({ assigneeId: ids.staffB });

  const staffCsv = (await api('staffA').get('/api/requests/export.csv')).text;
  assert.ok(staffCsv.includes(mine.reference));
  assert.ok(!staffCsv.includes(other.reference), 'staff never export requests they cannot see');

  const filtered = (await api('manager').get('/api/requests/export.csv?status=OPEN')).text;
  assert.ok(!filtered.includes(mine.reference), 'status filter applies');

  assert.equal((await anon().get('/api/requests/export.csv')).status, 401);
});
