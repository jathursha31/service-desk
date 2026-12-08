<p align="center"><img src="docs/brand/logo-lockup.svg" alt="ServiceDesk" width="300"></p>
<p align="center"><a href="https://github.com/jathursha31/service-desk/actions/workflows/ci.yml"><img src="https://github.com/jathursha31/service-desk/actions/workflows/ci.yml/badge.svg" alt="CI"></a></p>

# Service Desk — Customer & Service Request Management

A web app for a service company to register customers, log incoming service requests, assign them to staff and track them from **Open** to **Resolved**, with a dashboard and a full activity history.

![Manager dashboard](docs/screenshots/02-dashboard-manager.png)

| | |
|---|---|
| **Frontend** | React 19 + Vite, React Router, hand-built design system in plain CSS (light/dark, animated, responsive) — no UI library |
| **API** | Node.js 22+ / Express 5, REST + JSON |
| **Database** | SQLite through Node's built-in `node:sqlite` (no native build step), SQL migrations |
| **Auth** | JWT bearer tokens, bcrypt password hashes, role-based authorization on the server |
| **Validation** | zod schemas on every input, consistent JSON errors |
| **Tests** | 46 API tests with `node:test` + supertest on an in-memory database |
| **Delivery** | GitHub Actions CI (tests on Node 22 and 24, live demo run, frontend build, Docker smoke test) · one-command Docker image |

---

## 1. Quick start

### Option A — Docker (one command)

```powershell
docker compose up --build
```

Open **http://localhost:4000**. The image builds the React app and serves it from the API on one port. On the first start it loads the demo data and, unless you pass `JWT_SECRET`, generates a random secret that is kept in the `sd-data` volume (no secret is baked into the image). It runs as a non-root user with a healthcheck. Start again from fresh demo data with `docker compose down -v`.

### Option B — Node.js

Requirements: **Node.js 22.13 or newer** (`node -v`). Nothing else — the database is a file created automatically.

```powershell
cd backend
npm install
npm run setup      # creates backend/.env with a random JWT secret, creates the database and loads sample data
npm run dev        # API on http://localhost:4000
```

In a second terminal:

```powershell
cd frontend
npm install
npm run dev        # web app on http://localhost:5174
```

Open **http://localhost:5174** and sign in with a demo account (the login page has "Fill Manager / Fill Staff" buttons).

**Single-port option:** run `npm run build` in `frontend`, then `npm start` in `backend` — the API also serves the built app at http://localhost:4000.

### Demo credentials

| Role | Email | Password | Notes |
|---|---|---|---|
| Manager | `manager@demo.test` | `Manager@123` | Maya Fernando |
| Manager | `manager2@demo.test` | `Manager@123` | Ruwan Jayasuriya |
| Staff | `staff@demo.test` | `Staff@123` | Nimal Silva |
| Staff | `staff2@demo.test` | `Staff@123` | Priya Kumar |
| Staff | `staff3@demo.test` | `Staff@123` | Arun Rajan |
| Staff (disabled) | `inactive@demo.test` | `Staff@123` | Login is rejected — shows inactive-account handling |

These are demo-only accounts created by the seed script. They are not secrets.

### Useful commands (in `backend/`)

| Command | What it does |
|---|---|
| `npm run setup` | First-time setup: `.env` with a random secret + seed |
| `npm run seed` | **Resets** the database and reloads sample data (12 customers, 28 requests in every status with a month of history, ratings and SLA outcomes, 6 users) |
| `npm run migrate` | Applies pending SQL migrations only |
| `npm test` | Runs the API test suite |
| `npm run demo` | Walks a full request lifecycle plus rejection cases against the running API and prints each step |

## 2. Environment variables

`backend/.env.example` (copy to `backend/.env`, or let `npm run setup` do it):

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `4000` | API port |
| `JWT_SECRET` | – (required) | Signing key, ≥ 32 chars. The server refuses to start with a missing, short or example value |
| `JWT_EXPIRES_IN` | `8h` | Token lifetime |
| `DB_PATH` | `./data/servicedesk.db` | SQLite file (relative to `backend/`) |
| `CORS_ORIGIN` | `http://localhost:5174` | Allowed browser origin(s), comma-separated |

`.env` and the database file are git-ignored; only `.env.example` is committed.

## 3. Features

**Customers**
- Profiles with name, email, phone, company, notes and **one or more service addresses** (one marked primary).
- Search by name / email / phone / company, filter by city, sort, paginate.
- Duplicate emails rejected (case-insensitive); missing or malformed fields rejected with per-field messages.
- Deleting a customer that has requests, or an address that is in use or the last one, is blocked.

**Service requests**
- Create with customer, service address, category, title, description, priority (Low/Medium/High/Urgent) and preferred appointment date (cannot be in the past).
- Statuses **Open → Assigned → In Progress → Resolved**, plus **Cancelled**; reassignment supported.
- Filter by status (multi-select), priority, assignee (me / unassigned / person), search, sort; overdue appointments highlighted.
- Detail page shows a progress stepper, only the actions the current user may take, and the full history.
- **Workflow board (Kanban)** — drag a card between status columns. While dragging, only the columns this user may move it to light up; dropping on *Assigned*, *Resolved* or *Cancelled* opens the same assign / resolution-note / reason dialog as the detail page, and an illegal drop explains why. The server still checks every move.
- **Appointment calendar** — month view of preferred appointment dates coloured by status, overdue days tinted, a day panel with the details, and a switch to hide closed work.
- **CSV export** — download the filtered request list (same filters and same visibility rules as the screen) for Excel; cells that start with `= + - @` are neutralised to prevent formula injection.

**Service levels (SLA)** — every request gets a resolution target from its priority (Urgent 24 h, High 48 h, Medium 5 days, Low 10 days). Open work shows a live countdown that turns *at risk* in the last quarter of the window and *breached* after it; resolved work shows whether the target was met. Badges appear on the list, the board and the detail page (with a progress meter). The rules live in one file, `backend/src/domain/sla.js`.

**Customer satisfaction** — once a request is resolved, its technician or a manager records the customer's 1–5 star rating and comment (once only; the database refuses a second rating). It goes into the history and the analytics.

**Analytics** — throughput (logged vs resolved per day), average and median time to resolve, SLA compliance, average rating with distribution and recent comments, resolution time vs target per priority, work by category, open requests that need attention, and a per-technician table (managers only). Switch between 7, 30 and 90 days.

**Printable job sheet** — an A4 sheet per request for the technician (customer, site, fault, appointment, checklist, parts, satisfaction tick boxes, signatures), printable or savable as PDF from the browser.

**Dashboard** — counts by status, by priority (total and active), a status × priority matrix, unassigned, overdue and past-SLA counts, staff workload and recent activity. Staff see figures for their own work only.

**Premium interface**
- "Emerald & brass" design: deep forest-green and warm gold on an ivory (light) or near-black green (dark) canvas, an editorial serif (Fraunces) for headings with Manrope for body text, a custom icon set, frosted surfaces over slowly drifting light, and full **light / dark themes** (remembered per browser).
- **Command palette** — `Ctrl/⌘ + K` anywhere to jump to any request, customer or page, with keyboard navigation.
- Motion everywhere, all CSS/SVG with no animation library: page transitions, staggered cards and rows, count-up numbers, an animated status donut (hover a slice to focus it), shimmering priority bars, a status × priority heatmap, a glowing lifecycle stepper, button ripples, skeleton loaders, slide-in toasts after every action, and a confetti burst when a request is resolved.
- Respects `prefers-reduced-motion`; works down to phone width with a slide-out menu.

**Notifications** — a bell in the top bar shows changes other people made to work you can see (staff: their own requests only), with an unread count, a ring animation when something new arrives, and "mark all as read". It polls the activity feed every 20 seconds.

**Activity history** — every create, edit (with field-level before/after), assignment, status change and note is recorded with **actor and timestamp**. The table is append-only, enforced by database triggers.

## 4. Business rules and where they are enforced

| Rule | Enforcement |
|---|---|
| Reject duplicate customer emails | Service check → `409 DUPLICATE_EMAIL`; `UNIQUE COLLATE NOCASE` constraint as a backstop |
| Reject missing mandatory fields | zod schemas → `400 VALIDATION_ERROR` with a `details` list per field; `NOT NULL` columns |
| Only managers may assign or cancel | `domain/workflow.js#canPerform`, checked in the service layer → `403` |
| Staff may update only their assigned requests | `canView` / `canWork` → `403` (staff also can't see other staff's requests) |
| Prevent invalid status transitions | Transition table in `domain/workflow.js` → `422 INVALID_STATUS_TRANSITION`; DB `CHECK` keeps status and assignee consistent |
| Record actor and timestamp for changes | Every write records an `activity_log` row in the **same transaction** |
| Concurrent updates | Updates are conditional on the status/assignee that was read; losers get `409 STALE_REQUEST` instead of silently overwriting |

The status rules live in one file (`backend/src/domain/workflow.js`); the API returns `allowedActions` per request so the UI never offers a button the server would reject.

```
OPEN ──assign──▶ ASSIGNED ──start──▶ IN_PROGRESS ──resolve──▶ RESOLVED
  │               │  ▲ reassign        │  │ reassign → back to ASSIGNED
  └──── cancel (manager only) ────────┴──┴──────────────────▶ CANCELLED
```

## 5. Database

Schema: [`001_initial_schema.sql`](backend/src/db/migrations/001_initial_schema.sql), [`002_feedback.sql`](backend/src/db/migrations/002_feedback.sql) (satisfaction columns + guard trigger) · Sample data: [`backend/scripts/seed.js`](backend/scripts/seed.js)

```mermaid
erDiagram
  users ||--o{ service_requests : "assigned_to / created_by"
  users ||--o{ activity_log : actor
  customers ||--|{ customer_addresses : has
  customers ||--o{ service_requests : places
  customer_addresses ||--o{ service_requests : "service address"
  categories ||--o{ service_requests : classifies
  users {
    int id PK
    text email UK
    text role "MANAGER or STAFF"
    int is_active
  }
  customers {
    int id PK
    text name
    text email UK
    text phone
    text company
  }
  customer_addresses {
    int id PK
    int customer_id FK
    text label
    text line1
    text city
    text country
    int is_primary
  }
  categories {
    int id PK
    text name UK
  }
  service_requests {
    int id PK
    text reference UK
    int customer_id FK
    int address_id FK
    int category_id FK
    text priority
    text status
    text preferred_date
    int assigned_to FK
    int created_by FK
    int satisfaction_rating
    text satisfaction_comment
    int rated_by FK
  }
  activity_log {
    int id PK
    text entity_type
    int entity_id
    text action
    text from_status
    text to_status
    text message
    int actor_id FK
    text created_at
  }
```

Migrations are plain SQL files applied in order and recorded in `schema_migrations`; they run automatically when the API starts.

## 6. API

Full reference: **[docs/API.md](docs/API.md)** · Postman: **[docs/postman_collection.json](docs/postman_collection.json)** (import, run the two login requests, then run the "Lifecycle" folder with the Collection Runner).

| Area | Endpoints |
|---|---|
| Auth | `POST /api/auth/login`, `GET /api/auth/me` |
| Customers | `GET/POST /api/customers`, `GET/PUT/DELETE /api/customers/:id`, `POST/PUT/DELETE /api/customers/:id/addresses[/:addressId]`, `GET /api/customers/:id/activity`, `GET /api/customers/cities` |
| Requests | `GET/POST /api/requests`, `GET /api/requests/export.csv`, `GET/PATCH /api/requests/:id`, `POST /api/requests/:id/assign`, `POST /api/requests/:id/status`, `POST /api/requests/:id/notes` |
| Other | `POST /api/requests/:id/feedback`, `GET /api/analytics`, `GET /api/dashboard`, `GET /api/activity`, `GET /api/meta`, `GET /api/users`, `GET /api/health` |

Errors always look like `{ "error": { "code", "message", "details?" } }` with 400 / 401 / 403 / 404 / 409 / 422 / 429 / 500.

## 7. Testing and evidence

```powershell
cd backend
npm test
```

**Continuous integration** — [`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs on every push and pull request: the API tests on Node 22 and 24, a seeded server with the `npm run demo` walkthrough against it, the frontend production build, and a Docker build that starts the container and checks health, the web app and a login.

46 tests, all passing — output saved in [docs/test-results.txt](docs/test-results.txt). They cover login (good, bad, inactive, forged token, deactivated mid-session), customer validation and duplicates, search/filter/pagination, address rules, the complete lifecycle with history, every invalid transition, manager-only assign/cancel, staff isolation, reassignment, dashboard counts by role, the CSV export (escaping, formula-injection guard, staff visibility) and the appointment date-range filter, the SLA rules (on track / at risk / breached / met / missed), customer feedback (once only, resolved only, permissions, validation, database guard), the analytics report by role, and the database-level guards.

`npm run demo` (with the API running) prints a live walkthrough — see [docs/demo-lifecycle-output.txt](docs/demo-lifecycle-output.txt):

```
✔ Reject duplicate customer email (kamal.w@example.com exists) → HTTP 409 DUPLICATE_EMAIL
✔ Create request (OPEN) → HTTP 201 status=OPEN
✔ Reject OPEN → IN_PROGRESS (must be assigned first) → HTTP 422 INVALID_STATUS_TRANSITION
✔ Manager assigns to Nimal Silva (ASSIGNED) → HTTP 200 status=ASSIGNED
✔ Assigned staff cannot reassign it (manager only) → HTTP 403 FORBIDDEN
✔ Another staff member cannot view it → HTTP 403 FORBIDDEN
✔ Assigned staff starts work (IN_PROGRESS) → HTTP 200
✔ Staff cannot cancel (manager only) → HTTP 403 FORBIDDEN
✔ Assigned staff resolves (RESOLVED) → HTTP 200
✔ Reject RESOLVED → CANCELLED (final state) → HTTP 422
✔ Reject a tampered token → HTTP 401 UNAUTHENTICATED
...
All steps behaved as expected.
```

### Screenshots

Generated by `node scripts/capture-screenshots.mjs` (headless Edge/Chrome, both servers running).

| | |
|---|---|
| ![Login](docs/screenshots/01-login.png) Login | ![Customers](docs/screenshots/03-customers.png) Customer list with search and city filter |
| ![Customer detail](docs/screenshots/05-customer-detail.png) Customer with multiple service addresses | ![Validation](docs/screenshots/06-customer-validation-errors.png) Per-field validation errors |
| ![Requests](docs/screenshots/07-requests.png) Request list with filters | ![History](docs/screenshots/08-request-detail-history.png) Request lifecycle and history (incl. reassignment) |
| ![Activity](docs/screenshots/10-activity.png) Activity feed | ![Staff dashboard](docs/screenshots/11-dashboard-staff.png) Staff dashboard (own work only) |
| ![Forbidden](docs/screenshots/12-staff-forbidden-request.png) Staff opening another staff member's request → 403 | ![Mobile](docs/screenshots/13-mobile-dashboard.png) Mobile layout |
| ![Command palette](docs/screenshots/14-command-palette.png) Ctrl+K command palette | ![Dark dashboard](docs/screenshots/15-dashboard-dark.png) Dark theme |
| ![Dark request](docs/screenshots/16-request-detail-dark.png) Request lifecycle in dark theme | ![Board](docs/screenshots/17-board.png) Drag-and-drop workflow board |
| ![Calendar](docs/screenshots/18-calendar.png) Appointment calendar | ![Notifications](docs/screenshots/19-notifications.png) Staff notification bell |
| ![Mobile calendar](docs/screenshots/20-mobile-calendar.png) Calendar on a phone | ![Analytics](docs/screenshots/21-analytics.png) Performance analytics |
| ![Feedback](docs/screenshots/22-feedback-dialog.png) Recording customer feedback | ![Job sheet](docs/screenshots/23-job-sheet.png) Printable job sheet |

## 8. Demonstration script (≈5 minutes)

1. Sign in as **manager** → dashboard: counts by status and priority, workload, recent activity.
2. **Customers** → search "bakery", filter by Kandy → open Sunrise Bakery (two addresses).
3. **New customer** with an existing email (`kamal.w@example.com`) → duplicate rejected; submit empty → per-field errors.
4. **New request** for that customer → status Open; note only Edit / Assign / Cancel are offered.
5. **Assign** to Nimal Silva → Assigned. Log out.
6. Sign in as **staff** (Nimal) → dashboard shows only his work. Open the request → **Start work** → add a note → **Resolve** (try once without a note: rejected).
7. As staff, open `/requests/5` (Priya's) → **403**. There is no Assign or Cancel button for staff, and calling the API directly also returns 403 (`npm run demo` shows this).
8. Back as manager, open the request → full history with actor and time for every step; the Activity page shows it too.
9. **Board** → drag an Open card onto *In progress* (refused, with the reason), then onto *Assigned* (assign dialog). **Calendar** shows the appointment on its date. **Requests → Export CSV** downloads the filtered list. Sign in as staff again: the **bell** shows the manager's changes.
10. Open a resolved request → **Record feedback** (stars + comment) → **Job sheet** prints it. **Analytics** shows SLA compliance, ratings and the team table; SLA badges on the request list show what is about to breach.

## 9. Project structure

```
backend/
  src/
    app.js, server.js, config.js
    db/index.js                     connection, transactions, migration runner
    db/migrations/00*_*.sql         schema (001) and feedback columns (002)
    domain/workflow.js              statuses, transitions, who-can-do-what
    domain/sla.js                   resolution targets and SLA state
    schemas.js                      zod input validation
    middleware/auth.js              JWT verification, role guard
    middleware/errorHandler.js      uniform JSON errors
    services/                       customer, request, dashboard, analytics, activity logic
    routes/index.js                 REST routes
  scripts/  seed.js, migrate.js, setup-env.js, demo-lifecycle.js
  tests/    *.test.js (node:test + supertest)
frontend/
  src/pages/        Login, Dashboard, Customers, CustomerForm, CustomerDetail, Requests, RequestForm, RequestDetail, Board, Calendar, Analytics, JobSheet, Activity
  src/components/   Layout, CommandPalette, Notifications, Sla (badges, meter, stars), Toast, Icon, AddressFields, ui (badges, avatar, count-up, skeleton, modal)
  src/styles.css    design system: tokens, light/dark themes, motion
  src/lib/          api client, auth context, theme, hooks
docs/  API.md, postman_collection.json, test-results.txt, demo-lifecycle-output.txt, screenshots/, brand/ (logo)
scripts/capture-screenshots.mjs
Dockerfile, docker-compose.yml, docker-entrypoint.sh   container build and first-start setup
.github/workflows/ci.yml                               CI pipeline
```

## 10. Design decisions

- **SQLite via `node:sqlite`** — a real relational database with foreign keys, `CHECK` constraints and triggers, but zero install for the reviewer. Swapping to PostgreSQL would mean changing `db/index.js` and the SQL dialect in the migration; services use plain parameterised SQL.
- **Rules in one place** — `workflow.js` is pure functions used by the services and to compute `allowedActions`, so UI and API cannot disagree.
- **Defence in depth** — validation (zod) → authorization (service layer) → database constraints (UNIQUE, CHECK, FK, append-only triggers).
- **Staff visibility** — staff see requests assigned to them or that they logged themselves, but can only change the ones assigned to them.
- **Reassigning an in-progress request** moves it back to Assigned so the new person explicitly starts the work.
- **Customers are shared** — both roles can register and edit customers (front-desk work); only managers can delete.

## 11. Known limitations

- The token is kept in `localStorage` (simple for a demo; an httpOnly cookie with CSRF protection would be safer against XSS). There is no refresh token or server-side logout/revocation — tokens expire after `JWT_EXPIRES_IN`.
- No user-management screen: users and categories come from the seed script.
- No email/SMS notifications, photo/file attachments or reopening of resolved requests. SLA clocks run on calendar hours (no business hours or holidays), and feedback is entered by staff on the customer's behalf — there is no customer portal. In-app notifications use 20-second polling rather than WebSockets, and "read" state is stored per browser.
- The board and the calendar load up to 100 requests per view (the API page-size cap); a larger team would need per-column paging on the board.
- Drag and drop uses the HTML5 drag API, which phones do not support; on mobile the board scrolls column by column and cards open the detail page, where every action is available.
- SQLite suits a single server; many concurrent writers would call for PostgreSQL.
- `node:sqlite` is still marked experimental in Node 22/24 (the warning is suppressed in the npm scripts).
- The login rate limit is in memory, so it resets on restart and is per process.
- Dates are stored in UTC; the preferred date is a plain calendar date, compared against the server's UTC "today".
- Frontend has no automated tests; it was tested manually (see screenshots) and the API tests cover the rules it relies on.
