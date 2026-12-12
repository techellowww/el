// One person per browser while a timer runs (option 1), plus abandoned-timer sweep (fix B).
if (!/el_app_qa/.test(process.env.DATABASE_URL || "")) { console.error("refusing: not the QA database"); process.exit(1); }
const { call, p, check, done } = require('./lib');
const { T } = require('./api.js');
const users = JSON.parse(require('fs').readFileSync(process.argv[2] || __dirname + '/../results/qa_users.json', 'utf8'));
const ALEX = users.find((u) => u.id === 'user-employee-alpha'), E1 = users.find((u) => u.id === 'fda34816-3a0c-488a-acac-3a7f91401d80');
const PASS = 'Qa-switch-pass-1', B = 'http://localhost:3100';
const login = async (email, cookie) => {
  const r = await fetch(B + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: 'ch_session=' + cookie } : {}) }, body: JSON.stringify({ email, password: PASS }) });
  let b = {}; try { b = await r.json(); } catch {}
  return { s: r.status, b, setCookie: r.headers.get('set-cookie') || '' };
};
const status = async (cookie) => (await fetch(B + '/api/auth/session-status', { headers: cookie ? { Cookie: 'ch_session=' + cookie } : {} })).json();
const stopAll = () => p.timeEntry.updateMany({ where: { userId: { in: [ALEX.id, E1.id] }, isRunning: true }, data: { isRunning: false, stoppedAt: new Date() } });
(async () => {
  await stopAll();
  const proj = (await call('emp', 'GET', '/api/projects')).b.projects[0].id;
  let s = await status(T.emp);
  check('W1', 'Status: signed in, no timer', s.signedIn === true && s.timerRunning === false && /Alex/.test(s.name), s);
  s = await status(null);
  check('W2', 'Status when nobody is signed in', s.signedIn === false, s);
  let r = await login(E1.email, T.emp);
  check('W3', 'No timer running: another person may sign in', r.s === 200, { s: r.s });

  r = await call('emp', 'POST', '/api/time', { action: 'START', projectId: proj, screenShared: true, deviceId: 'qa-switch' });
  const alexTimer = r.b.timer && r.b.timer.id;
  check('W4', 'Alex starts a timer', r.s === 200 && !!alexTimer, { s: r.s });
  s = await status(T.emp);
  check('W5', 'Status shows Alex timer running', s.timerRunning === true, s);
  r = await login(E1.email, T.emp);
  check('W6', 'Another person is blocked while Alex timer runs', r.s === 409 && /Alex/.test(r.b.error) && r.b.code === 'TIMER_RUNNING_FOR_OTHER_USER' && !/ch_session=/.test(r.setCookie), { s: r.s, b: r.b });
  check('W7', 'Alex timer still running after the blocked attempt', (await p.timeEntry.findUnique({ where: { id: alexTimer } })).isRunning === true);
  r = await login(ALEX.email, T.emp);
  check('W8', 'Alex himself can sign in again on the same browser', r.s === 200, { s: r.s });
  r = await login(E1.email, null);
  check('W9', 'Another browser (no cookie) is not affected', r.s === 200, { s: r.s });
  r = await fetch(B + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: 'ch_session=' + T.emp }, body: JSON.stringify({ email: E1.email, password: 'wrong-password' }) });
  check('W10', 'Wrong password still says wrong password (no timer info leaked)', r.status === 401);

  // Paused timer also blocks
  await p.timeEntry.update({ where: { id: alexTimer }, data: { pausedAt: new Date(), lastActivityAt: new Date() } });
  r = await login(E1.email, T.emp);
  check('W11', 'A paused (not stopped) timer also blocks', r.s === 409, { s: r.s });
  await p.timeEntry.update({ where: { id: alexTimer }, data: { pausedAt: null } });

  // Abandoned timer (no heartbeat > 3 min) does not block, and is closed up to the last heartbeat
  const last = new Date(Date.now() - 5 * 60 * 1000);
  await p.timeEntry.update({ where: { id: alexTimer }, data: { lastActivityAt: last } });
  r = await login(E1.email, T.emp);
  const closed = await p.timeEntry.findUnique({ where: { id: alexTimer } });
  check('W12', 'Abandoned timer does not block the next person', r.s === 200, { s: r.s });
  check('W13', 'Abandoned timer is closed at the last heartbeat, not now', closed.isRunning === false && Math.abs(new Date(closed.stoppedAt).getTime() - last.getTime()) < 5000, { stoppedAt: closed.stoppedAt });

  // Fix B: another user's request closes an abandoned timer even without the scheduler
  r = await call('emp', 'POST', '/api/time', { action: 'START', projectId: proj, screenShared: true, deviceId: 'qa-switch' });
  const t2 = r.b.timer && r.b.timer.id;
  await p.timeEntry.update({ where: { id: t2 }, data: { lastActivityAt: new Date(Date.now() - 4 * 60 * 1000) } });
  console.log('   waiting 65s for the once-a-minute sweep window...');
  await new Promise((res) => setTimeout(res, 65000));
  await call('emp2', 'GET', '/api/time');
  check('W14', "Someone else's normal request closes Alex's abandoned timer (no scheduler)", (await p.timeEntry.findUnique({ where: { id: t2 } })).isRunning === false);
  r = await call('emp', 'POST', '/api/time', { action: 'START', projectId: proj, screenShared: true, deviceId: 'qa-switch' });
  const t3 = r.b.timer && r.b.timer.id;
  await call('emp2', 'GET', '/api/time');
  check('W15', 'A live timer (fresh heartbeat) is never closed by the sweep', (await p.timeEntry.findUnique({ where: { id: t3 } })).isRunning === true);
  await stopAll();
  await done(__dirname + '/../results/switch.results.json');
})().catch((e) => { console.error('CRASH', e); process.exit(1); });
