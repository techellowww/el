// Calendar access: only admins and employees with canManageCalendar can create, edit and delete meetings.
const { call, p, check, done } = require('./lib');
const EMP = 'user-employee-alpha', PROJ = 'proj-bakery-redesign';
const start = new Date(Date.now() + 4 * 24 * 3600 * 1000);
const ev = (title) => ({ title, startTime: start.toISOString(), endTime: new Date(start.getTime() + 3600000).toISOString(), projectId: PROJ });
const made = [];
(async () => {
  await p.user.update({ where: { id: EMP }, data: { canManageCalendar: false } });
  let r = await call('emp', 'POST', '/api/events', ev('[QA] no access'));
  check('C1', 'Employee without calendar access cannot create a meeting', r.s === 403, { s: r.s, b: r.b });
  r = await call('emp', 'GET', '/api/auth/me');
  check('C2', '/api/auth/me says no access for that employee', r.s === 200 && r.b.user.canManageCalendar === false, r.b.user && r.b.user.canManageCalendar);
  r = await call('admin', 'GET', '/api/auth/me');
  check('C3', 'Admins always have calendar access', r.b.user.canManageCalendar === true);

  r = await call('admin', 'PATCH', `/api/employees/${EMP}`, { canManageCalendar: true });
  check('C4', 'Admin can give an employee calendar access', r.s === 200 && (await p.user.findUnique({ where: { id: EMP } })).canManageCalendar === true, { s: r.s });
  r = await call('admin', 'GET', '/api/employees');
  check('C5', 'Employees list shows the access', r.b.employees.find((e) => e.id === EMP).canManageCalendar === true);
  r = await call('emp', 'POST', '/api/events', ev('[QA] with access'));
  if (r.b && r.b.event) made.push(r.b.event.id);
  check('C6', 'Employee with access can create a meeting on their project', r.s === 200 && !!(r.b.event && r.b.event.id), { s: r.s, b: r.s !== 200 ? r.b : undefined });
  const evId = r.b.event && r.b.event.id;
  r = await call('emp', 'PUT', `/api/events/${evId}`, { title: '[QA] with access (edited)' });
  check('C7', 'Employee with access can edit their own meeting', r.s === 200, { s: r.s });

  r = await call('emp', 'PATCH', `/api/employees/${EMP}`, { canManageCalendar: true });
  check('C8', 'Employee cannot change calendar access themselves', r.s === 403 || r.s === 401, { s: r.s });

  await call('admin', 'PATCH', `/api/employees/${EMP}`, { canManageCalendar: false });
  r = await call('emp', 'PUT', `/api/events/${evId}`, { title: 'x' });
  check('C9', 'After access is removed, editing is refused at once', r.s === 403, { s: r.s });
  r = await call('emp', 'DELETE', `/api/events/${evId}`);
  check('C10', 'After access is removed, deleting is refused', r.s === 403, { s: r.s });
  r = await call('emp', 'GET', '/api/events');
  check('C11', 'Employee without access still sees meetings they are in', r.s === 200 && r.b.events.some((e) => e.id === evId), { s: r.s });
  r = await call('admin', 'DELETE', `/api/events/${evId}`);
  check('C12', 'Admin can still delete it', r.s === 200, { s: r.s });

  r = await call('admin', 'POST', '/api/employees', { name: 'QA Cal Person', email: `qa-cal-${Date.now()}@clienthub.local`, password: 'Qa-test-pass-123', role: 'EMPLOYEE', canManageCalendar: true, assignedClientIds: [] });
  const nu = r.b.employee || r.b.user || r.b;
  check('C13', 'New employee can be created with calendar access ticked', r.s === 200 || r.s === 201 ? (await p.user.findFirst({ where: { name: 'QA Cal Person' }, orderBy: { createdAt: 'desc' } })).canManageCalendar === true : false, { s: r.s });
  r = await call('admin', 'POST', '/api/employees', { name: 'QA Cal Person 2', email: `qa-cal2-${Date.now()}@clienthub.local`, password: 'Qa-test-pass-123', role: 'EMPLOYEE', assignedClientIds: [] });
  check('C14', 'New employee without the tick has no calendar access', (await p.user.findFirst({ where: { name: 'QA Cal Person 2' }, orderBy: { createdAt: 'desc' } })).canManageCalendar === false, { s: r.s });
  await p.user.deleteMany({ where: { name: { in: ['QA Cal Person', 'QA Cal Person 2'] } } });
  await p.event.deleteMany({ where: { id: { in: made } } }).catch(() => {});
  await done(__dirname + '/../results/calaccess.results.json');
})().catch(async (e) => { console.error('CRASH', e); process.exit(1); });
