// Resets the database and loads demo data: users, categories, customers and
// service requests in every status, each with a realistic activity history.
//
//   npm run seed
//
// WARNING: drops every table first, so all existing data is lost.
// The tables are dropped in place (not by deleting the file), so this also works
// while the API is running - which matters on Windows, where open files are locked.
import bcrypt from 'bcryptjs';
import { db, migrate, transaction } from '../src/db/index.js';

db.exec('PRAGMA foreign_keys = OFF');
const tables = db
  .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
  .all()
  .map((t) => t.name);
transaction(() => {
  for (const t of tables) db.exec(`DROP TABLE IF EXISTS "${t}"`);
});
db.exec('PRAGMA foreign_keys = ON');
migrate({ log: true });

// ---------------------------------------------------------------------------
// Demo accounts (documented in the README). Demo-only passwords; not secrets.
const USERS = [
  { key: 'maya', name: 'Maya Fernando', email: 'manager@demo.test', role: 'MANAGER', password: 'Manager@123' },
  { key: 'ruwan', name: 'Ruwan Jayasuriya', email: 'manager2@demo.test', role: 'MANAGER', password: 'Manager@123' },
  { key: 'nimal', name: 'Nimal Silva', email: 'staff@demo.test', role: 'STAFF', password: 'Staff@123' },
  { key: 'priya', name: 'Priya Kumar', email: 'staff2@demo.test', role: 'STAFF', password: 'Staff@123' },
  { key: 'arun', name: 'Arun Rajan', email: 'staff3@demo.test', role: 'STAFF', password: 'Staff@123' },
  { key: 'old', name: 'Former Employee', email: 'inactive@demo.test', role: 'STAFF', password: 'Staff@123', inactive: true },
];

const CATEGORIES = [
  ['Installation', 'New equipment or service installation'],
  ['Repair', 'Fault or breakdown that needs fixing'],
  ['Maintenance', 'Scheduled or preventive maintenance'],
  ['Inspection', 'Site survey or safety inspection'],
  ['Billing', 'Questions about invoices or payments'],
  ['Other', 'Anything else'],
];

const CUSTOMERS = [
  ['Kamal Wickramasinghe', 'kamal.w@example.com', '+94 77 123 4501', null, [['Home', '12 Galle Road', 'Colombo']]],
  ['Sunrise Bakery', 'orders@sunrisebakery.example.com', '+94 11 245 7788', 'Sunrise Bakery (Pvt) Ltd', [
    ['Main shop', '45 Main Street', 'Kandy'], ['Warehouse', '3 Factory Lane', 'Kandy']]],
  ['Dilini Perera', 'dilini.perera@example.com', '+94 71 555 0192', null, [['Home', '88 Lake Drive', 'Negombo']]],
  ['Harbour View Hotel', 'facilities@harbourview.example.com', '+94 91 222 3344', 'Harbour View Hotel', [
    ['Hotel', '1 Fort Rampart', 'Galle'], ['Staff quarters', '9 Church Street', 'Galle']]],
  ['Thushan Selvaraj', 'thushan.s@example.com', '+94 76 410 2288', null, [['Home', '27 Hospital Road', 'Jaffna']]],
  ['Green Leaf Pharmacy', 'admin@greenleaf.example.com', '+94 37 223 9910', 'Green Leaf Pharmacy', [
    ['Branch', '102 Puttalam Road', 'Kurunegala']]],
  ['Anjali Fernando', 'anjali.f@example.com', '+94 72 908 1123', null, [['Apartment', '5/2 Marine Drive', 'Colombo']]],
  ['Blue Ocean Traders', 'it@blueocean.example.com', '+94 11 287 6543', 'Blue Ocean Traders', [
    ['Head office', '220 Union Place', 'Colombo'], ['Store', '14 Station Road', 'Negombo']]],
  ['Mohamed Rizwan', 'rizwan.m@example.com', '+94 75 300 4455', null, [['Home', '61 Peradeniya Road', 'Kandy']]],
  ['Lotus Dental Clinic', 'reception@lotusdental.example.com', '+94 81 220 1199', 'Lotus Dental Clinic', [
    ['Clinic', '8 Temple Street', 'Kandy']]],
  ['Saman Bandara', 'saman.b@example.com', '+94 70 789 6612', null, [['Home', '19 Beach Road', 'Galle']]],
  ['Northern Tech School', 'office@northerntech.example.com', '+94 21 222 7070', 'Northern Tech School', [
    ['Campus', '400 KKS Road', 'Jaffna']]],
];

// Each request: [customerIdx, addressIdx, category, title, priority, preferredDayOffset, createdDaysAgo, path]
// path is the list of steps after creation, actors by key.
const REQUESTS = [
  [0, 0, 'Repair', 'Air conditioner not cooling', 'HIGH', 2, 1, []],
  [1, 0, 'Maintenance', 'Quarterly oven servicing', 'MEDIUM', 6, 2, []],
  [2, 0, 'Installation', 'Install water purifier', 'LOW', 9, 1, []],
  [3, 0, 'Inspection', 'Fire alarm inspection', 'URGENT', 1, 3, [['assign', 'maya', 'nimal']]],
  [4, 0, 'Repair', 'Water heater leaking', 'HIGH', 3, 2, [['assign', 'maya', 'priya']]],
  [5, 0, 'Maintenance', 'Cold room temperature check', 'MEDIUM', 4, 4, [['assign', 'ruwan', 'arun']]],
  [6, 0, 'Repair', 'Ceiling fan making noise', 'LOW', -2, 6, [['assign', 'maya', 'nimal'], ['start', 'nimal']]],
  [7, 0, 'Installation', 'Network cabling for new desks', 'HIGH', 1, 5, [['assign', 'maya', 'priya'], ['start', 'priya']]],
  [3, 1, 'Repair', 'Generator fails to start', 'URGENT', 0, 2, [['assign', 'maya', 'arun'], ['start', 'arun'],
    ['note', 'arun', 'Ordered a replacement starter motor, arriving tomorrow.']]],
  [8, 0, 'Maintenance', 'Annual AC service', 'MEDIUM', -5, 10, [['assign', 'maya', 'nimal'], ['start', 'nimal'],
    ['resolve', 'nimal', 'Cleaned filters and recharged gas. Unit cooling normally.'], ['rate', 'maya', 5, 'Very polite technician, explained everything.']]],
  [9, 0, 'Inspection', 'Electrical safety inspection', 'HIGH', -7, 12, [['assign', 'ruwan', 'priya'], ['start', 'priya'],
    ['resolve', 'priya', 'Inspection passed. Certificate emailed to clinic.'], ['rate', 'priya', 4, null]]],
  [10, 0, 'Repair', 'Kitchen sink blocked', 'MEDIUM', -3, 8, [['assign', 'maya', 'arun'], ['start', 'arun'],
    ['resolve', 'arun', 'Cleared blockage and replaced trap seal.'], ['rate', 'ruwan', 3, 'Fixed, but arrived two hours late.']]],
  [11, 0, 'Installation', 'Projector installation in lab', 'LOW', -1, 9, [['assign', 'maya', 'nimal'],
    ['reassign', 'maya', 'priya', 'Nimal is on leave this week'], ['start', 'priya'],
    ['resolve', 'priya', 'Projector mounted and tested with lab PCs.']]],
  [0, 0, 'Billing', 'Duplicate charge on invoice', 'LOW', 4, 7, [['cancel', 'maya', 'Customer resolved it with their bank.']]],
  [1, 1, 'Repair', 'Freezer door seal broken', 'MEDIUM', 2, 6, [['assign', 'maya', 'arun'],
    ['cancel', 'ruwan', 'Customer replaced the freezer.']]],
  [7, 1, 'Maintenance', 'Server room AC check', 'HIGH', 5, 3, [['assign', 'maya', 'nimal'], ['start', 'nimal']]],
  [5, 0, 'Other', 'Request for maintenance contract quote', 'LOW', 10, 1, []],
  [2, 0, 'Repair', 'Doorbell not working', 'LOW', 8, 0, []],
  // Older, closed work (ids 19+) so the analytics page has a history to show.
  [6, 0, 'Repair', 'Washing machine drain fault', 'MEDIUM', -24, 26, [['assign', 'maya', 'nimal'], ['start', 'nimal'], ['wait', 20],
    ['resolve', 'nimal', 'Replaced drain pump.'], ['rate', 'maya', 5, 'Fast and tidy — thank you!']]],
  [3, 0, 'Maintenance', 'Kitchen exhaust hood cleaning', 'HIGH', -22, 23, [['assign', 'maya', 'arun'], ['start', 'arun'], ['wait', 60],
    ['resolve', 'arun', 'Degreased hood and replaced filters.'], ['rate', 'ruwan', 2, 'Took three days, kitchen was disrupted.']]],
  [8, 0, 'Installation', 'Ceiling light installation', 'LOW', -18, 20, [['assign', 'ruwan', 'priya'], ['start', 'priya'], ['wait', 30],
    ['resolve', 'priya', 'Installed four LED panels.'], ['rate', 'priya', 5, 'Neat wiring, very professional.']]],
  [7, 0, 'Repair', 'Office UPS beeping', 'URGENT', -16, 17, [['assign', 'maya', 'arun'], ['start', 'arun'],
    ['resolve', 'arun', 'Battery bank replaced.'], ['rate', 'maya', 4, 'Quick response on an urgent issue.']]],
  [4, 0, 'Maintenance', 'Solar panel cleaning', 'LOW', -14, 15, [['assign', 'maya', 'nimal'], ['start', 'nimal'], ['wait', 40],
    ['resolve', 'nimal', 'Panels cleaned, output back to normal.'], ['rate', 'nimal', 4, null]]],
  [9, 0, 'Repair', 'Dental chair hydraulics', 'URGENT', -11, 12, [['assign', 'maya', 'priya'], ['start', 'priya'], ['wait', 30],
    ['resolve', 'priya', 'Resealed hydraulic cylinder.'], ['rate', 'maya', 3, 'Worked out in the end, but took more than a day.']]],
  [11, 0, 'Inspection', 'Lab fire extinguisher check', 'MEDIUM', -9, 10, [['assign', 'ruwan', 'nimal'], ['start', 'nimal'],
    ['resolve', 'nimal', 'All extinguishers tagged and in date.'], ['rate', 'ruwan', 5, null]]],
  [10, 0, 'Repair', 'Garage door motor', 'HIGH', -6, 7, [['assign', 'maya', 'arun'], ['start', 'arun'],
    ['resolve', 'arun', 'Motor capacitor replaced.']]],
  [1, 0, 'Maintenance', 'Display fridge defrost', 'MEDIUM', -4, 5, [['assign', 'maya', 'priya'], ['start', 'priya'], ['wait', 10],
    ['resolve', 'priya', 'Defrosted and reset thermostat.'], ['rate', 'maya', 5, 'Saved our stock — brilliant.']]],
  [5, 0, 'Installation', 'Barcode printer setup', 'LOW', -20, 21, [['cancel', 'maya', 'Customer bought a different model.']]],
];

const day = 24 * 60 * 60 * 1000;
const dateOnly = (offsetDays) => new Date(Date.now() + offsetDays * day).toISOString().slice(0, 10);

transaction(() => {
  const userIds = {};
  for (const u of USERS) {
    userIds[u.key] = Number(
      db
        .prepare('INSERT INTO users (name, email, password_hash, role, is_active, created_at) VALUES (?, ?, ?, ?, ?, ?)')
        .run(u.name, u.email, bcrypt.hashSync(u.password, 10), u.role, u.inactive ? 0 : 1, new Date(Date.now() - 30 * day).toISOString())
        .lastInsertRowid
    );
  }
  const nameOf = Object.fromEntries(USERS.map((u) => [u.key, u.name]));

  const categoryIds = {};
  for (const [name, description] of CATEGORIES) {
    categoryIds[name] = Number(
      db.prepare('INSERT INTO categories (name, description) VALUES (?, ?)').run(name, description).lastInsertRowid
    );
  }

  const log = db.prepare(
    `INSERT INTO activity_log (entity_type, entity_id, action, from_status, to_status, message, metadata, actor_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  const customerRows = CUSTOMERS.map(([name, email, phone, company, addresses], i) => {
    const createdAt = new Date(Date.now() - (20 - i) * day).toISOString();
    const id = Number(
      db
        .prepare('INSERT INTO customers (name, email, phone, company, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(name, email, phone, company, userIds.maya, createdAt, createdAt).lastInsertRowid
    );
    const addressIds = addresses.map(([label, line1, city], j) =>
      Number(
        db
          .prepare(
            'INSERT INTO customer_addresses (customer_id, label, line1, city, country, is_primary, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
          )
          .run(id, label, line1, city, 'Sri Lanka', j === 0 ? 1 : 0, createdAt).lastInsertRowid
      )
    );
    log.run('CUSTOMER', id, 'CUSTOMER_CREATED', null, null, `Customer ${name} registered`, null, userIds.maya, createdAt);
    return { id, addressIds };
  });

  REQUESTS.forEach(([ci, ai, category, title, priority, prefOffset, createdAgo, steps]) => {
    const customer = customerRows[ci];
    let t = Date.now() - createdAgo * day - 3 * 60 * 60 * 1000;
    const at = () => new Date(t).toISOString();
    const createdAt = at();
    const creator = createdAgo % 2 ? 'maya' : 'ruwan';
    const id = Number(
      db
        .prepare(
          `INSERT INTO service_requests (customer_id, address_id, category_id, title, description, priority, preferred_date,
             status, created_by, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'OPEN', ?, ?, ?)`
        )
        .run(
          customer.id,
          customer.addressIds[ai],
          categoryIds[category],
          title,
          `${title}. Reported by the customer over the phone; please call before visiting.`,
          priority,
          dateOnly(prefOffset),
          userIds[creator],
          createdAt,
          createdAt
        ).lastInsertRowid
    );
    const reference = `SR-${String(id).padStart(5, '0')}`;
    db.prepare('UPDATE service_requests SET reference = ? WHERE id = ?').run(reference, id);
    log.run('REQUEST', id, 'REQUEST_CREATED', null, 'OPEN', `Request ${reference} created with ${priority} priority`, null, userIds[creator], createdAt);

    let status = 'OPEN';
    let assignee = null;
    for (const [kind, actor, arg, extra] of steps) {
      if (kind === 'wait') {
        t += actor * 60 * 60 * 1000;
        continue;
      }
      t += (2 + Math.floor(Math.random() * 5)) * 60 * 60 * 1000; // a few hours later
      if (t > Date.now()) t = Date.now() - 60 * 1000;
      const now = at();
      if (kind === 'assign' || kind === 'reassign') {
        const msg = assignee ? `Reassigned from ${nameOf[assignee]} to ${nameOf[arg]}${extra ? `: ${extra}` : ''}` : `Assigned to ${nameOf[arg]}`;
        db.prepare("UPDATE service_requests SET status = 'ASSIGNED', assigned_to = ?, updated_at = ? WHERE id = ?").run(userIds[arg], now, id);
        log.run('REQUEST', id, assignee ? 'REQUEST_REASSIGNED' : 'REQUEST_ASSIGNED', status, 'ASSIGNED', msg,
          JSON.stringify({ assigneeId: userIds[arg], previousAssigneeId: assignee ? userIds[assignee] : null }), userIds[actor], now);
        status = 'ASSIGNED';
        assignee = arg;
      } else if (kind === 'start') {
        db.prepare("UPDATE service_requests SET status = 'IN_PROGRESS', updated_at = ? WHERE id = ?").run(now, id);
        log.run('REQUEST', id, 'STATUS_CHANGED', status, 'IN_PROGRESS', 'Work started', null, userIds[actor], now);
        status = 'IN_PROGRESS';
      } else if (kind === 'resolve') {
        db.prepare("UPDATE service_requests SET status = 'RESOLVED', resolution_note = ?, resolved_at = ?, updated_at = ? WHERE id = ?").run(arg, now, now, id);
        log.run('REQUEST', id, 'STATUS_CHANGED', status, 'RESOLVED', `Resolved: ${arg}`, JSON.stringify({ note: arg }), userIds[actor], now);
        status = 'RESOLVED';
      } else if (kind === 'cancel') {
        db.prepare("UPDATE service_requests SET status = 'CANCELLED', cancel_reason = ?, cancelled_at = ?, updated_at = ? WHERE id = ?").run(arg, now, now, id);
        log.run('REQUEST', id, 'STATUS_CHANGED', status, 'CANCELLED', `Cancelled: ${arg}`, JSON.stringify({ note: arg }), userIds[actor], now);
        status = 'CANCELLED';
      } else if (kind === 'rate') {
        db.prepare('UPDATE service_requests SET satisfaction_rating = ?, satisfaction_comment = ?, rated_at = ?, rated_by = ? WHERE id = ?')
          .run(arg, extra, now, userIds[actor], id);
        log.run('REQUEST', id, 'FEEDBACK_RECORDED', null, null, `Customer rated the service ${arg}/5${extra ? `: ${extra}` : ''}`,
          JSON.stringify({ rating: arg, comment: extra }), userIds[actor], now);
      } else if (kind === 'note') {
        log.run('REQUEST', id, 'NOTE_ADDED', null, null, arg, null, userIds[actor], now);
      }
    }
  });
});

const counts = db
  .prepare(
    `SELECT (SELECT COUNT(*) FROM users) AS users, (SELECT COUNT(*) FROM customers) AS customers,
            (SELECT COUNT(*) FROM service_requests) AS requests, (SELECT COUNT(*) FROM activity_log) AS activity`
  )
  .get();
console.log(`Seeded ${counts.users} users, ${counts.customers} customers, ${counts.requests} requests, ${counts.activity} activity entries.`);
console.log('Demo logins:  manager@demo.test / Manager@123   staff@demo.test / Staff@123');
