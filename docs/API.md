# API reference

Base URL: `http://localhost:4000/api` · JSON in, JSON out · A Postman collection is in [`postman_collection.json`](postman_collection.json).

## Authentication

Every endpoint except `GET /health` and `POST /auth/login` needs a header:

```
Authorization: Bearer <token>
```

Tokens are JWTs (HS256) that expire after `JWT_EXPIRES_IN` (default 8 h). The user is re-loaded from the database on every call, so a deactivated account is locked out immediately.

## Errors

All errors share one shape:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Some fields are missing or invalid",
    "details": [{ "field": "email", "message": "Email is required" }]
  }
}
```

| HTTP | `code` | When |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Missing/invalid fields (`details` lists each field), bad query params, bad ids |
| 400 | `INVALID_JSON` | Body is not valid JSON |
| 401 | `UNAUTHENTICATED` | No token, bad/expired token, wrong login, inactive account |
| 403 | `FORBIDDEN` | Logged in but not allowed (role or ownership) |
| 404 | `NOT_FOUND` | Record or route does not exist |
| 409 | `DUPLICATE_EMAIL` | Customer email already used (case-insensitive) |
| 409 | `CUSTOMER_HAS_REQUESTS`, `LAST_ADDRESS`, `ADDRESS_IN_USE`, `ADDRESS_LIMIT` | Delete/insert blocked to protect data |
| 409 | `STALE_REQUEST` | Someone else changed the request between your read and write |
| 422 | `INVALID_STATUS_TRANSITION` | Status change not allowed by the workflow (`details: {from, to}`) |
| 422 | `REQUEST_CLOSED` | Editing a resolved/cancelled request |
| 422 | `ALREADY_ASSIGNED` | Assigning to the current assignee |
| 429 | `TOO_MANY_REQUESTS` | More than 20 login attempts per 15 min per IP |
| 500 | `INTERNAL_ERROR` | Unexpected error (details are logged on the server, never sent) |

## Roles

| Action | Manager | Staff |
|---|---|---|
| View / create / edit customers and addresses | ✔ | ✔ |
| Delete a customer | ✔ | ✘ |
| Create a request | ✔ | ✔ |
| View a request | all | assigned to them or created by them |
| Edit details, add notes | ✔ | only requests assigned to them |
| Assign / reassign | ✔ | ✘ |
| Start work (→ IN_PROGRESS), resolve (→ RESOLVED) | ✔ | only requests assigned to them |
| Cancel | ✔ | ✘ |
| Dashboard / activity | everything | their own requests and actions |
| List users | ✔ | ✘ |

## Request workflow

```
OPEN ──assign──▶ ASSIGNED ──start──▶ IN_PROGRESS ──resolve──▶ RESOLVED
  │               │  ▲ reassign        │  │ reassign → back to ASSIGNED
  └──── cancel (manager) ─────────────┴──┴──────────────────▶ CANCELLED
```

RESOLVED and CANCELLED are final. Resolving needs a resolution note; cancelling needs a reason. Every change writes an activity entry with the actor, timestamp, from/to status and details.

---

## Endpoints

### Auth

| Method | Path | Body | Response |
|---|---|---|---|
| POST | `/auth/login` | `{ email, password }` | `200 { token, user }` |
| GET | `/auth/me` | – | `200 { user }` |
| GET | `/health` | – | `200 { status: "ok" }` |

### Reference data

| Method | Path | Notes |
|---|---|---|
| GET | `/meta` | `{ statuses, priorities, transitions, categories }` |
| GET | `/users?role=STAFF` | Manager only. Active users, for the assignee picker |

### Customers

| Method | Path | Notes |
|---|---|---|
| GET | `/customers` | Query: `search` (name/email/phone/company), `city`, `sort` (`name`, `-name`, `createdAt`, `-createdAt`), `page`, `pageSize` (≤100). Returns `{ data, page, pageSize, total }` with `openRequests` and `primaryCity` per row |
| GET | `/customers/cities` | Distinct cities, for the filter |
| POST | `/customers` | `201`. Body below |
| GET | `/customers/:id` | Customer with `addresses` |
| PUT | `/customers/:id` | `{ name, email, phone, company?, notes? }` |
| DELETE | `/customers/:id` | Manager only. `204`; `409` if the customer has requests |
| GET | `/customers/:id/activity` | History of the customer |
| POST | `/customers/:id/addresses` | Address body. `201` with the updated customer |
| PUT | `/customers/:id/addresses/:addressId` | Address body |
| DELETE | `/customers/:id/addresses/:addressId` | `409` if it is the last address or used by a request |

```json
POST /customers
{
  "name": "Jane Perera",
  "email": "jane@example.com",
  "phone": "+94 77 123 4567",
  "company": "Optional Ltd",
  "notes": "Optional",
  "addresses": [
    { "label": "Home", "line1": "12 Galle Road", "line2": null, "city": "Colombo",
      "state": null, "postalCode": "00300", "country": "Sri Lanka", "isPrimary": true }
  ]
}
```

Rules: name, email, phone and at least one address (line1, city, country) are required; email must be valid and unique (case-insensitive, stored lower-case); phone is 7–20 digits with `+ ( ) -` and spaces allowed; up to 10 addresses; exactly one is primary.

### Service requests

| Method | Path | Notes |
|---|---|---|
| GET | `/requests` | Query: `status` (comma list), `priority` (comma list), `assignedTo` (`me`, `unassigned` or a user id), `customerId`, `categoryId`, `search` (reference/title/customer), `dateFrom` / `dateTo` (preferred appointment date range, `YYYY-MM-DD`, inclusive — used by the calendar), `sort` (`-createdAt`, `createdAt`, `-priority`, `priority`, `preferredDate`, `-preferredDate`), `page`, `pageSize` |
| GET | `/requests/export.csv` | Same filters as `GET /requests` (no paging) and the same visibility rules. Returns `text/csv` (UTF-8 with BOM) as an attachment. Cells starting with `= + - @` are prefixed with `'` to stop spreadsheet formula injection |
| POST | `/requests` | `201`. Body below. Starts as `OPEN` |
| GET | `/requests/:id` | Request with `history` (newest first) and `allowedActions` for the caller |
| PATCH | `/requests/:id` | Any of `title, description, priority, preferredDate, categoryId, addressId`. Unknown fields (e.g. `status`) are rejected |
| POST | `/requests/:id/assign` | Manager. `{ assigneeId, note? }`. Assignee must be an active STAFF user |
| POST | `/requests/:id/status` | `{ status: "IN_PROGRESS" \| "RESOLVED" \| "CANCELLED", note }` — `note` required for RESOLVED and CANCELLED |
| POST | `/requests/:id/notes` | `{ note }` — adds a note to the history |
| POST | `/requests/:id/feedback` | `201`. `{ rating: 1–5, comment? }` — customer satisfaction, by the assignee or a manager, **resolved requests only** (`422` otherwise), **once** (`409 FEEDBACK_EXISTS`) |

Every request also carries:

- `sla` — `{ state, targetHours, dueAt, remainingHours?, elapsedHours }`, where `state` is `ON_TRACK`, `AT_RISK` (last 25% of the window), `BREACHED`, `MET` or `MISSED`; `null` when cancelled. Targets: URGENT 24 h, HIGH 48 h, MEDIUM 120 h, LOW 240 h, counted from creation to resolution.
- `feedback` — `{ rating, comment, recordedAt, recordedBy }` or `null`.

```json
POST /requests
{
  "customerId": 3,
  "addressId": 4,
  "categoryId": 2,
  "title": "Water heater leaking",
  "description": "Leak under the tank since this morning",
  "priority": "HIGH",
  "preferredDate": "2026-12-10"
}
```

Rules: all fields required; `priority` ∈ LOW, MEDIUM, HIGH, URGENT; `preferredDate` must be a real `YYYY-MM-DD` date, today or later; the address must belong to the customer; the category must exist.

Example response (shortened):

```json
{
  "id": 19, "reference": "SR-00019", "status": "ASSIGNED", "priority": "HIGH",
  "customer": { "id": 3, "name": "Dilini Perera", "email": "...", "phone": "..." },
  "assignee": { "id": 3, "name": "Nimal Silva" },
  "allowedActions": ["edit", "note", "assign", "start", "cancel"],
  "history": [
    { "action": "REQUEST_ASSIGNED", "fromStatus": "OPEN", "toStatus": "ASSIGNED",
      "message": "Assigned to Nimal Silva", "actor": { "id": 1, "name": "Maya Fernando", "role": "MANAGER" },
      "createdAt": "2026-12-07T14:00:00.954Z" }
  ]
}
```

### Dashboard and activity

| Method | Path | Notes |
|---|---|---|
| GET | `/dashboard` | `totals` (requests, active, unassigned, overdue, slaBreached, slaAtRisk, customers*), `byStatus`, `byPriority`, `activeByPriority`, `matrix[status][priority]`, `workload`* per staff, `recentActivity`. *Manager only. Staff figures cover only their requests |
| GET | `/analytics` | Query: `days` = 7, 30 (default) or 90. `totals` (created, resolved, avg/median resolution hours, SLA compliance %, open breached / at risk, avg rating), `trend` per day, `byPriority` (avg hours vs target, compliance), `byCategory`, `satisfaction.distribution`, `recentFeedback`, `attention` (open work at risk or breached), `team`* per technician. *Manager only; staff see their own work |
| GET | `/activity` | Query: `entityType` (`REQUEST`/`CUSTOMER`), `actorId`, `page`, `pageSize` |
