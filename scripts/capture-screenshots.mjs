// Captures the README screenshots with a headless Edge/Chrome over the DevTools protocol.
// No extra packages needed (uses Node's built-in fetch and WebSocket, Node 22+).
//
//   node scripts/capture-screenshots.mjs
//
// Needs the API (:4000) and frontend (:5174) running with seeded data.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const WEB = process.env.WEB_URL || 'http://localhost:5174';
const API = process.env.API_URL || 'http://localhost:4000';
const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'screenshots');
const PORT = 9333;
const BROWSERS = [
  process.env.BROWSER,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean);

const exe = BROWSERS.find((p) => fs.existsSync(p));
if (!exe) throw new Error('No Edge/Chrome found; set BROWSER=/path/to/browser');
fs.mkdirSync(OUT, { recursive: true });

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'sd-shots-'));
const browser = spawn(exe, [
  '--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
  '--no-first-run', '--hide-scrollbars', '--window-size=1366,900', 'about:blank',
]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let target;
for (let i = 0; i < 50 && !target; i++) {
  await sleep(200);
  target = await fetch(`http://127.0.0.1:${PORT}/json/list`).then((r) => r.json()).then((l) => l.find((t) => t.type === 'page')).catch(() => null);
}
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let seq = 0;
const pending = new Map();
ws.addEventListener('message', (e) => {
  const msg = JSON.parse(e.data);
  if (msg.id && pending.has(msg.id)) {
    pending.get(msg.id)(msg);
    pending.delete(msg.id);
  }
});
const send = (method, params = {}) =>
  new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, (m) => (m.error ? reject(new Error(m.error.message)) : resolve(m.result)));
    ws.send(JSON.stringify({ id, method, params }));
  });
const evaluate = (expression) => send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }).then((r) => r.result.value);

async function setViewport(width, height, mobile = false) {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
}
async function go(url) {
  await send('Page.navigate', { url: WEB + url });
  await sleep(2200); // let entrance animations, count-ups and charts finish
}
async function shot(name, fullPage = true) {
  let clip;
  if (fullPage) {
    const { cssContentSize } = await send('Page.getLayoutMetrics');
    clip = { x: 0, y: 0, width: cssContentSize.width, height: Math.min(cssContentSize.height, 3000), scale: 1 };
  }
  const { data } = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: fullPage, ...(clip ? { clip } : {}) });
  fs.writeFileSync(path.join(OUT, `${name}.png`), Buffer.from(data, 'base64'));
  console.log(`saved docs/screenshots/${name}.png`);
}
async function loginAs(email, password) {
  const { token } = await fetch(`${API}/api/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }),
  }).then((r) => r.json());
  await go('/login');
  await evaluate(`localStorage.setItem('sd_token', ${JSON.stringify(token)}); localStorage.setItem('sd_theme', 'light')`);
}

try {
  await send('Page.enable');
  await setViewport(1366, 900);

  await go('/login');
  await evaluate("localStorage.clear(); localStorage.setItem('sd_theme', 'light')");
  await go('/login');
  await shot('01-login', false);

  await loginAs('manager@demo.test', 'Manager@123');
  await go('/');
  await shot('02-dashboard-manager');
  await go('/customers');
  await shot('03-customers');
  await go('/customers?city=Kandy');
  await shot('04-customers-filtered-by-city');
  await go('/customers/2');
  await shot('05-customer-detail');
  await go('/customers/new');
  await evaluate(`document.querySelector('form .form-actions .btn-primary').click()`);
  await sleep(800);
  await shot('06-customer-validation-errors');
  await go('/requests');
  await shot('07-requests');
  // Most recent request created by the demo script / UI, else a seeded one with a reassignment
  await go('/requests/13');
  await shot('08-request-detail-history');
  await go('/requests/new');
  await evaluate(`document.querySelector('form .form-actions .btn-primary').click()`);
  await sleep(800);
  await shot('09-request-validation-errors');
  await go('/activity');
  await shot('10-activity');
  // Command palette (Ctrl+K) with a search typed in
  await go('/');
  await evaluate("window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true }))");
  await sleep(300);
  await send('Input.insertText', { text: 'bak' });
  await sleep(900);
  await shot('14-command-palette', false);
  // Kanban board and calendar
  await go('/board');
  await shot('17-board');
  await go('/calendar');
  await shot('18-calendar');
  // Analytics, customer feedback and the printable job sheet
  await go('/analytics');
  await shot('21-analytics');
  await go('/requests/26');
  await evaluate("[...document.querySelectorAll('button')].find((b) => b.textContent.includes('Record feedback')).click()");
  await sleep(500);
  await evaluate("document.querySelectorAll('.modal .stars button')[4].click()");
  await sleep(400);
  await shot('22-feedback-dialog', false);
  await go('/requests/13/print');
  await shot('23-job-sheet');
  // Dark theme
  await evaluate("localStorage.setItem('sd_theme', 'dark')");
  await go('/');
  await shot('15-dashboard-dark');
  await go('/requests/13');
  await shot('16-request-detail-dark');
  await evaluate("localStorage.setItem('sd_theme', 'light')");

  await loginAs('staff@demo.test', 'Staff@123');
  await go('/');
  await shot('11-dashboard-staff');
  await go('/requests/5');
  await shot('12-staff-forbidden-request', false);
  // Staff notification bell (managers' changes to their requests)
  await go('/');
  await evaluate("document.querySelector('.notif-btn').click()");
  await sleep(700);
  await shot('19-notifications', false);

  await setViewport(390, 844, true);
  await loginAs('manager@demo.test', 'Manager@123');
  await go('/');
  await shot('13-mobile-dashboard', false);
  await go('/calendar');
  await shot('20-mobile-calendar', false);
} finally {
  ws.close();
  browser.kill();
}
