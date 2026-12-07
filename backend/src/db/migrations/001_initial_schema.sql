-- 001_initial_schema.sql
-- Core schema for the Customer & Service Request Management system.
-- Timestamps are stored as ISO-8601 UTC strings (e.g. 2026-12-07T10:15:30.123Z).

CREATE TABLE users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  name          TEXT    NOT NULL,
  email         TEXT    NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT    NOT NULL,
  role          TEXT    NOT NULL CHECK (role IN ('MANAGER', 'STAFF')),
  is_active     INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE customers (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT    NOT NULL,
  email      TEXT    NOT NULL UNIQUE COLLATE NOCASE,   -- duplicate emails are rejected
  phone      TEXT    NOT NULL,
  company    TEXT,
  notes      TEXT,
  created_by INTEGER REFERENCES users (id),
  created_at TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_customers_name ON customers (name);

CREATE TABLE customer_addresses (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_id INTEGER NOT NULL REFERENCES customers (id) ON DELETE CASCADE,
  label       TEXT    NOT NULL DEFAULT 'Main',
  line1       TEXT    NOT NULL,
  line2       TEXT,
  city        TEXT    NOT NULL,
  state       TEXT,
  postal_code TEXT,
  country     TEXT    NOT NULL,
  is_primary  INTEGER NOT NULL DEFAULT 0 CHECK (is_primary IN (0, 1)),
  created_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_addresses_customer ON customer_addresses (customer_id);
CREATE INDEX idx_addresses_city ON customer_addresses (city COLLATE NOCASE);

CREATE TABLE categories (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT    NOT NULL UNIQUE COLLATE NOCASE,
  description TEXT,
  is_active   INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1))
);

CREATE TABLE service_requests (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  reference       TEXT    UNIQUE,                    -- human friendly id, e.g. SR-00042
  customer_id     INTEGER NOT NULL REFERENCES customers (id) ON DELETE RESTRICT,
  address_id      INTEGER NOT NULL REFERENCES customer_addresses (id) ON DELETE RESTRICT,
  category_id     INTEGER NOT NULL REFERENCES categories (id),
  title           TEXT    NOT NULL,
  description     TEXT    NOT NULL,
  priority        TEXT    NOT NULL CHECK (priority IN ('LOW', 'MEDIUM', 'HIGH', 'URGENT')),
  status          TEXT    NOT NULL DEFAULT 'OPEN'
                  CHECK (status IN ('OPEN', 'ASSIGNED', 'IN_PROGRESS', 'RESOLVED', 'CANCELLED')),
  preferred_date  TEXT    NOT NULL,                  -- YYYY-MM-DD
  assigned_to     INTEGER REFERENCES users (id),
  resolution_note TEXT,
  cancel_reason   TEXT,
  created_by      INTEGER NOT NULL REFERENCES users (id),
  created_at      TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at      TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  resolved_at     TEXT,
  cancelled_at    TEXT,
  -- Integrity guard: an open request has no assignee; assigned/in-progress/resolved ones must have one.
  CHECK (
    (status = 'OPEN' AND assigned_to IS NULL)
    OR (status IN ('ASSIGNED', 'IN_PROGRESS', 'RESOLVED') AND assigned_to IS NOT NULL)
    OR status = 'CANCELLED'
  )
);
CREATE INDEX idx_requests_status ON service_requests (status);
CREATE INDEX idx_requests_priority ON service_requests (priority);
CREATE INDEX idx_requests_assignee ON service_requests (assigned_to);
CREATE INDEX idx_requests_customer ON service_requests (customer_id);

-- Append-only audit trail: who did what, and when.
CREATE TABLE activity_log (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  entity_type TEXT    NOT NULL CHECK (entity_type IN ('CUSTOMER', 'REQUEST')),
  entity_id   INTEGER NOT NULL,
  action      TEXT    NOT NULL,
  from_status TEXT,
  to_status   TEXT,
  message     TEXT    NOT NULL,
  metadata    TEXT,                                   -- JSON
  actor_id    INTEGER NOT NULL REFERENCES users (id),
  created_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_activity_entity ON activity_log (entity_type, entity_id);
CREATE INDEX idx_activity_created ON activity_log (created_at);

-- The audit trail cannot be edited or deleted through SQL.
CREATE TRIGGER trg_activity_no_update BEFORE UPDATE ON activity_log
BEGIN SELECT RAISE(ABORT, 'activity_log is append-only'); END;
CREATE TRIGGER trg_activity_no_delete BEFORE DELETE ON activity_log
BEGIN SELECT RAISE(ABORT, 'activity_log is append-only'); END;
