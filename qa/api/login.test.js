// Login for both roles + simultaneous sign-in cases (same browser, different browsers, admin and employee).
if (!/el_app_qa/.test(process.env.DATABASE_URL || "")) { console.error("refusing: not the QA database"); process.exit(1); }
const { p, check, done } = require('./lib');
const users = JSON.parse(require('fs').readFileSync(__dirname + '/../results/qa_users.json', 'utf8'));
const ADMIN = users.find((u) => u.id === 'user-admin-alpha'), ALEX = users.find((u) => u.id === 'user-employee-alpha'), E1 = users.find((u) => u.id === 'fda34816-3a0c-488a-acac-3a7f91401d80');
const PASS = 'Qa-switch-pass-1', B = 'http://localhost:3100';
const login = async (email, password = PASS, cookie) => {
  const r = await fetch(B + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: 'ch_session=' + cookie } : {}) }, body: JSON.stringify({ email, password }) });
  let b = {}; try { b = await r.json(); } catch {}
  const m = (r.headers.get('set-cookie') || '').match(/ch_session=([^;]+)/);
  return { s: r.status, b, token: m ? m[1] : null, setCookie: r.headers.get('set-cookie') || '' };
};
const api = async (token, method, path, body) => { const r = await fetch(B + path, { method, headers: { 'Content-Type': 'application/json', Cookie: 'ch_session=' + token }, body: body ? JSON.stringify(body) : undefined }); let b = {}; try { b = await r.json(); } catch {} return { s: r.status, b }; };
const stopAll = () => p.timeEntry.updateMany({ where: { userId: { in: users.map((u) => u.id) }, isRunning: true }, data: { isRunning: false, stoppedAt: new Date() } });
(async () => {
  await stopAll();
  await p.auditLog.deleteMany({ where: { action: 'LOGIN_FAILED', entityId: { in: users.map((u) => u.email.toLowerCase()) } } });
  // --- login
  let a = await login(ADMIN.email); check('G1', 'Admin signs in', a.s === 200 && a.b.user.role === 'ADMIN' && !!a.token, { s: a.s });
  check('G2', 'Session cookie is httpOnly and not readable by scripts', /HttpOnly/i.test(a.setCookie) && /SameSite/i.test(a.setCookie));
  check('G3', 'Sign-in response does not return the password hash', !JSON.stringify(a.b).includes('passwordHash'));
  let e = await login(ALEX.email); check('G4', 'Employee signs in', e.s === 200 && e.b.user.role === 'EMPLOYEE' && !!e.token, { s: e.s });
  let r = await login(ALEX.email.toUpperCase()); check('G5', 'Email is not case sensitive', r.s === 200, { s: r.s });
  r = await login(ALEX.email, 'wrong'); check('G6', 'Wrong password refused', r.s === 401 && !r.token, { s: r.s });
  r = await login('nobody-' + Date.now() + '@clienthub.local'); check('G7', 'Unknown email refused with the same message', r.s === 401 && r.b.error === 'Invalid email or password', r.b);
  r = await login('', ''); check('G8', 'Empty fields refused', r.s === 400, { s: r.s });
  r = await api(a.token, 'GET', '/api/auth/me'); check('G9', 'Admin session works', r.s === 200 && r.b.user.id === ADMIN.id);
  r = await api(e.token, 'POST', '/api/employees', { name: 'x', email: 'qa-x@clienthub.local', password: 'Qa-x-12345!', role: 'ADMIN' }); { const l = await api(e.token, 'GET', '/api/employees'); check('G10', 'Employee session cannot use admin-only API (create staff); staff list has names only', r.s === 403 && l.s === 200 && JSON.stringify(l.b).indexOf('@') === -1, { create: r.s, list: l.s }); }
  // deactivated employee
  await p.user.update({ where: { id: E1.id }, data: { isActive: false } });
  r = await login(E1.email); check('G11', 'Deactivated employee cannot sign in', r.s === 403, { s: r.s });
  await p.user.update({ where: { id: E1.id }, data: { isActive: true } });
  const e1 = await login(E1.email);
  await api(a.token, 'PATCH', `/api/employees/${E1.id}`, { isActive: false });
  r = await api(e1.token, 'GET', '/api/auth/me'); check('G12', 'Deactivating ends an open session at once', r.s === 401, { s: r.s });
  await api(a.token, 'PATCH', `/api/employees/${E1.id}`, { isActive: true });
  r = await fetch(B + '/api/auth/logout', { method: 'POST', headers: { Cookie: 'ch_session=' + e.token } });
  check('G13', 'Sign out clears the cookie', /ch_session=;|Max-Age=0|Expires=Thu, 01 Jan 1970/i.test(r.headers.get('set-cookie') || ''));
  r = await api(e.token, 'GET', '/api/auth/me'); check('G13b', 'After signing out, the old session cookie no longer works', r.s === 401, { s: r.s });
  e = await login(ALEX.email);

  // --- simultaneous: different browsers
  const proj = (await api(e.token, 'GET', '/api/projects')).b.projects[0].id;
  const adminProj = (await api(a.token, 'GET', '/api/projects')).b.projects[0].id;
  const browser1 = (await login(ALEX.email)).token, browser2 = (await login(ALEX.email)).token;
  check('G14', 'Same employee can be signed in on two browsers', !!browser1 && !!browser2 && (await api(browser2, 'GET', '/api/auth/me')).s === 200);
  r = await api(browser1, 'POST', '/api/time', { action: 'START', projectId: proj, screenShared: true, deviceId: 'pc-1' });
  check('G15', 'Timer starts on browser 1', r.s === 200, { s: r.s });
  r = await api(browser2, 'POST', '/api/time', { action: 'START', projectId: proj, screenShared: true, deviceId: 'pc-2' });
  check('G16', 'Same person cannot start a second timer on browser 2', r.s === 400 && /already have a running timer/i.test(r.b.error || ''), r.b);
  r = await api(browser2, 'GET', '/api/time');
  check('G17', 'Browser 2 sees the timer running on browser 1', !!(r.b.activeTimer && r.b.activeTimer.deviceId === 'pc-1'));
  r = await api(browser2, 'POST', '/api/time', { action: 'STOP', deviceId: 'pc-2' });
  const stillRunning = await p.timeEntry.count({ where: { isRunning: true, userId: ALEX.id } });
  check('G17b', 'Browser 2 cannot stop the timer running on browser 1', r.s === 403 && stillRunning === 1, { s: r.s, stillRunning });
  const a2 = await login(ADMIN.email);
  r = await api(a2.token, 'POST', '/api/time', { action: 'START', projectId: adminProj, screenShared: true, deviceId: 'pc-3' });
  check('G18', 'Admin and employee timers run at the same time on different browsers', r.s === 200 && (await p.timeEntry.count({ where: { isRunning: true, userId: { in: [ADMIN.id, ALEX.id] } } })) === 2, { s: r.s });
  r = await api(a2.token, 'GET', '/api/employees');
  check('G19', 'Admin sees the employee as currently tracking', !!r.b.employees.find((x) => x.id === ALEX.id).activeTimer);

  // --- simultaneous: same browser (cookie of the first person present)
  r = await login(E1.email, PASS, browser1);
  check('G20', "Employee cannot sign in on top of another employee's running timer", r.s === 409 && !r.token, { s: r.s });
  r = await login(ADMIN.email, PASS, browser1);
  check('G21', "Admin cannot sign in on top of an employee's running timer", r.s === 409 && !r.token, { s: r.s });
  r = await login(ALEX.email, PASS, a2.token);
  check('G22', "Employee cannot sign in on top of the admin's running timer", r.s === 409 && !r.token, { s: r.s });
  r = await login(ADMIN.email, PASS, a2.token);
  check('G23', 'Admin can sign in again as themselves', r.s === 200, { s: r.s });
  r = await api(browser1, 'POST', '/api/time', { action: 'STOP', deviceId: 'pc-1' });
  check('G23b', 'Browser 1, where the timer started, can stop it', r.s === 200 && (await p.timeEntry.count({ where: { isRunning: true, userId: ALEX.id } })) === 0, { s: r.s });
  r = await login(E1.email, PASS, browser1);
  check('G24', 'After the timer stops, the next person can sign in', r.s === 200 && !!r.token, { s: r.s });
  await stopAll();
  await done(__dirname + '/../results/login.results.json');
})().catch((err) => { console.error('CRASH', err); process.exit(1); });
