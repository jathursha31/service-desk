import { db, transaction, nowIso } from '../db/index.js';
import { conflict, notFound } from '../utils/errors.js';
import * as activity from './activityService.js';

export function toAddressDto(a) {
  return {
    id: a.id,
    label: a.label,
    line1: a.line1,
    line2: a.line2,
    city: a.city,
    state: a.state,
    postalCode: a.postal_code,
    country: a.country,
    isPrimary: !!a.is_primary,
  };
}

function toCustomerDto(c, addresses) {
  const dto = {
    id: c.id,
    name: c.name,
    email: c.email,
    phone: c.phone,
    company: c.company,
    notes: c.notes,
    createdAt: c.created_at,
    updatedAt: c.updated_at,
  };
  if (addresses) dto.addresses = addresses.map(toAddressDto);
  if (c.open_requests !== undefined) dto.openRequests = c.open_requests;
  if (c.primary_city !== undefined) dto.primaryCity = c.primary_city;
  return dto;
}

const addressesOf = (customerId) =>
  db.prepare('SELECT * FROM customer_addresses WHERE customer_id = ? ORDER BY is_primary DESC, id').all(customerId);

function assertEmailFree(email, exceptId = 0) {
  const existing = db.prepare('SELECT id FROM customers WHERE email = ? AND id <> ?').get(email, exceptId);
  if (existing)
    throw conflict('A customer with this email already exists', 'DUPLICATE_EMAIL', [
      { field: 'email', message: 'This email is already registered to another customer' },
    ]);
}

const insertAddress = db.prepare(`
  INSERT INTO customer_addresses (customer_id, label, line1, line2, city, state, postal_code, country, is_primary)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
`);

function addAddressRow(customerId, a, isPrimary) {
  return insertAddress.run(customerId, a.label, a.line1, a.line2, a.city, a.state, a.postalCode, a.country, isPrimary ? 1 : 0)
    .lastInsertRowid;
}

export function getById(id) {
  const c = db.prepare('SELECT * FROM customers WHERE id = ?').get(id);
  if (!c) throw notFound('Customer');
  return toCustomerDto(c, addressesOf(id));
}

const SORTS = {
  name: 'c.name COLLATE NOCASE ASC',
  '-name': 'c.name COLLATE NOCASE DESC',
  createdAt: 'c.created_at ASC',
  '-createdAt': 'c.created_at DESC',
};

export function list({ search, city, sort, page, pageSize }) {
  const where = [];
  const params = [];
  if (search) {
    where.push('(c.name LIKE ? OR c.email LIKE ? OR c.phone LIKE ? OR c.company LIKE ?)');
    const like = `%${search}%`;
    params.push(like, like, like, like);
  }
  if (city) {
    where.push('EXISTS (SELECT 1 FROM customer_addresses a WHERE a.customer_id = c.id AND a.city = ? COLLATE NOCASE)');
    params.push(city);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const total = db.prepare(`SELECT COUNT(*) AS n FROM customers c ${whereSql}`).get(...params).n;
  const rows = db
    .prepare(
      `SELECT c.*,
        (SELECT COUNT(*) FROM service_requests r WHERE r.customer_id = c.id AND r.status NOT IN ('RESOLVED','CANCELLED')) AS open_requests,
        (SELECT city FROM customer_addresses a WHERE a.customer_id = c.id ORDER BY a.is_primary DESC, a.id LIMIT 1) AS primary_city
       FROM customers c ${whereSql}
       ORDER BY ${SORTS[sort]}, c.id
       LIMIT ? OFFSET ?`
    )
    .all(...params, pageSize, (page - 1) * pageSize);
  return { data: rows.map((r) => toCustomerDto(r)), page, pageSize, total };
}

export function cities() {
  return db
    .prepare('SELECT DISTINCT city FROM customer_addresses ORDER BY city COLLATE NOCASE')
    .all()
    .map((r) => r.city);
}

export function create(input, actor) {
  assertEmailFree(input.email);
  const id = transaction(() => {
    const now = nowIso();
    const customerId = Number(
      db
        .prepare(
          `INSERT INTO customers (name, email, phone, company, notes, created_by, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(input.name, input.email, input.phone, input.company, input.notes, actor.id, now, now).lastInsertRowid
    );
    const primaryIndex = Math.max(0, input.addresses.findIndex((a) => a.isPrimary));
    input.addresses.forEach((a, i) => addAddressRow(customerId, a, i === primaryIndex));
    activity.record({
      entityType: 'CUSTOMER',
      entityId: customerId,
      action: 'CUSTOMER_CREATED',
      message: `Customer ${input.name} registered`,
      actorId: actor.id,
      at: now,
    });
    return customerId;
  });
  return getById(id);
}

export function update(id, input, actor) {
  const before = db.prepare('SELECT * FROM customers WHERE id = ?').get(id);
  if (!before) throw notFound('Customer');
  assertEmailFree(input.email, id);

  const changes = {};
  for (const [key, col] of [['name', 'name'], ['email', 'email'], ['phone', 'phone'], ['company', 'company'], ['notes', 'notes']]) {
    if ((before[col] ?? null) !== (input[key] ?? null)) changes[key] = { from: before[col], to: input[key] };
  }
  if (Object.keys(changes).length === 0) return getById(id);

  transaction(() => {
    const now = nowIso();
    db.prepare('UPDATE customers SET name = ?, email = ?, phone = ?, company = ?, notes = ?, updated_at = ? WHERE id = ?').run(
      input.name,
      input.email,
      input.phone,
      input.company,
      input.notes,
      now,
      id
    );
    activity.record({
      entityType: 'CUSTOMER',
      entityId: id,
      action: 'CUSTOMER_UPDATED',
      message: `Updated ${Object.keys(changes).join(', ')}`,
      metadata: { changes },
      actorId: actor.id,
      at: now,
    });
  });
  return getById(id);
}

export function remove(id, actor) {
  const c = db.prepare('SELECT * FROM customers WHERE id = ?').get(id);
  if (!c) throw notFound('Customer');
  const n = db.prepare('SELECT COUNT(*) AS n FROM service_requests WHERE customer_id = ?').get(id).n;
  if (n > 0) throw conflict(`Cannot delete: this customer has ${n} service request(s)`, 'CUSTOMER_HAS_REQUESTS');
  transaction(() => {
    db.prepare('DELETE FROM customers WHERE id = ?').run(id);
    activity.record({
      entityType: 'CUSTOMER',
      entityId: id,
      action: 'CUSTOMER_DELETED',
      message: `Customer ${c.name} (${c.email}) deleted`,
      actorId: actor.id,
    });
  });
}

function setPrimary(customerId, addressId) {
  db.prepare('UPDATE customer_addresses SET is_primary = CASE WHEN id = ? THEN 1 ELSE 0 END WHERE customer_id = ?').run(
    addressId,
    customerId
  );
}

function touch(customerId, now) {
  db.prepare('UPDATE customers SET updated_at = ? WHERE id = ?').run(now, customerId);
}

const fmtAddress = (a) => [a.line1, a.city].filter(Boolean).join(', ');

export function addAddress(customerId, input, actor) {
  getById(customerId);
  const count = db.prepare('SELECT COUNT(*) AS n FROM customer_addresses WHERE customer_id = ?').get(customerId).n;
  if (count >= 10) throw conflict('A customer can have at most 10 addresses', 'ADDRESS_LIMIT');
  transaction(() => {
    const now = nowIso();
    const addrId = addAddressRow(customerId, input, false);
    if (input.isPrimary || count === 0) setPrimary(customerId, addrId);
    touch(customerId, now);
    activity.record({
      entityType: 'CUSTOMER',
      entityId: customerId,
      action: 'ADDRESS_ADDED',
      message: `Added address "${input.label}": ${fmtAddress(input)}`,
      actorId: actor.id,
      at: now,
    });
  });
  return getById(customerId);
}

export function updateAddress(customerId, addressId, input, actor) {
  const before = db.prepare('SELECT * FROM customer_addresses WHERE id = ? AND customer_id = ?').get(addressId, customerId);
  if (!before) throw notFound('Address');
  transaction(() => {
    const now = nowIso();
    db.prepare(
      `UPDATE customer_addresses SET label = ?, line1 = ?, line2 = ?, city = ?, state = ?, postal_code = ?, country = ?
       WHERE id = ?`
    ).run(input.label, input.line1, input.line2, input.city, input.state, input.postalCode, input.country, addressId);
    if (input.isPrimary) setPrimary(customerId, addressId);
    touch(customerId, now);
    activity.record({
      entityType: 'CUSTOMER',
      entityId: customerId,
      action: 'ADDRESS_UPDATED',
      message: `Updated address "${input.label}": ${fmtAddress(input)}`,
      actorId: actor.id,
      at: now,
    });
  });
  return getById(customerId);
}

export function removeAddress(customerId, addressId, actor) {
  const addr = db.prepare('SELECT * FROM customer_addresses WHERE id = ? AND customer_id = ?').get(addressId, customerId);
  if (!addr) throw notFound('Address');
  const count = db.prepare('SELECT COUNT(*) AS n FROM customer_addresses WHERE customer_id = ?').get(customerId).n;
  if (count <= 1) throw conflict('A customer must keep at least one service address', 'LAST_ADDRESS');
  const used = db.prepare('SELECT COUNT(*) AS n FROM service_requests WHERE address_id = ?').get(addressId).n;
  if (used > 0) throw conflict(`This address is used by ${used} service request(s) and cannot be deleted`, 'ADDRESS_IN_USE');
  transaction(() => {
    db.prepare('DELETE FROM customer_addresses WHERE id = ?').run(addressId);
    if (addr.is_primary) {
      const next = db.prepare('SELECT id FROM customer_addresses WHERE customer_id = ? ORDER BY id LIMIT 1').get(customerId);
      setPrimary(customerId, next.id);
    }
    const now = nowIso();
    touch(customerId, now);
    activity.record({
      entityType: 'CUSTOMER',
      entityId: customerId,
      action: 'ADDRESS_REMOVED',
      message: `Removed address "${addr.label}": ${fmtAddress(addr)}`,
      actorId: actor.id,
      at: now,
    });
  });
  return getById(customerId);
}
