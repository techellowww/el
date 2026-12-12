// Calendar access edge cases.
const { call, p, check, raw, done } = require('./lib');
const EMP = 'user-employee-alpha', EMP2 = 'fda34816-3a0c-488a-acac-3a7f91401d80', PROJ = 'proj-bakery-redesign', OTHER = 'proj-apex-fleet';
const start = new Date(Date.now() + 6 * 24 * 3600 * 1000);
const ev = (title, extra = {}) => ({ title, startTime: start.toISOString(), endTime: new Date(start.getTime() + 3600000).toISOString(), ...extra });
const made = [], users = [];
const flag = async (id) => (await p.user.findUnique({ where: { id }, select: { canManageCalendar: true } })).canManageCalendar;
(async () => {
  await p.user.updateMany({ where: { id: { in: [EMP, EMP2] } }, data: { canManageCalendar: false } });
  await call('admin', 'PATCH', `/api/employees/${EMP}`, { canManageCalendar: true });
  const other = await p.project.findUnique({ where: { id: OTHER }, select: { clientId: true } });

  let r = await call('emp', 'POST', '/api/events', ev('[QA] no project'));
  check('E1', 'With access, a meeting still needs a project', r.s === 400, { s: r.s });
  r = await call('emp', 'POST', '/api/events', ev('[QA] other project', { projectId: OTHER }));
  check('E2', 'With access, cannot create on a project they are not on', r.s === 403 || r.s === 404, { s: r.s });
  r = await call('emp', 'POST', '/api/events', ev('[QA] other client', { projectId: PROJ, clientId: other.clientId }));
  check('E3', 'With access, cannot attach a client they are not on', r.s === 404 || r.s === 403, { s: r.s });

  r = await call('admin', 'POST', '/api/events', ev('[QA] admin meeting', { projectId: PROJ, selectedEmployeeIds: [EMP] }));
  const adminEv = r.b.event && r.b.event.id; made.push(adminEv);
  check('E4', 'Admin creates a meeting with the employee invited', r.s === 200 && !!adminEv, { s: r.s });
  r = await call('emp', 'PUT', `/api/events/${adminEv}`, { title: 'hijack' });
  check('E5', "With access, cannot edit the admin's meeting", r.s === 403, { s: r.s });
  r = await call('emp', 'DELETE', `/api/events/${adminEv}`);
  check('E6', "With access, cannot delete the admin's meeting", r.s === 403, { s: r.s });

  r = await call('emp', 'POST', '/api/events', ev('[QA] emp meeting', { projectId: PROJ }));
  const empEv = r.b.event && r.b.event.id; made.push(empEv);
  const att = await p.eventAttendee.findMany({ where: { eventId: empEv } });
  check('E7', 'Employee meeting is created and the project team is invited', r.s === 200 && att.some((a) => a.userId === EMP), { s: r.s, attendees: att.length });
  r = await call('emp2', 'PUT', `/api/events/${empEv}`, { title: 'hijack' });
  check('E8', "Another employee cannot edit it", r.s === 403 || r.s === 404, { s: r.s });
  r = await call('beta', 'PUT', `/api/events/${empEv}`, { title: 'hijack' });
  check('E9', 'Admin of another account cannot edit it', r.s === 404, { s: r.s });
  r = await call('beta', 'DELETE', `/api/events/${empEv}`);
  check('E10', 'Admin of another account cannot delete it', r.s === 404, { s: r.s });
  r = await call('beta', 'PATCH', `/api/employees/${EMP}`, { canManageCalendar: false });
  check('E11', 'Admin of another account cannot change the access', (r.s === 404 || r.s === 403) && (await flag(EMP)) === true, { s: r.s });
  r = await call(null, 'POST', '/api/events', ev('[QA] signed out', { projectId: PROJ }));
  check('E12', 'Signed out cannot create', r.s === 401, { s: r.s });
  r = await call('emp2', 'PATCH', `/api/employees/${EMP2}`, { canManageCalendar: true });
  check('E13', 'Employee cannot grant themselves access', (r.s === 403 || r.s === 401) && (await flag(EMP2)) === false, { s: r.s });

  r = await call('emp', 'GET', '/api/events');
  check('E14', 'Employee sees both meetings in their list', r.s === 200 && [adminEv, empEv].every((id) => r.b.events.some((e) => e.id === id)), { s: r.s });
  r = await call('admin', 'PUT', `/api/events/${empEv}`, { title: '[QA] emp meeting (admin edit)' });
  check('E15', "Admin can edit the employee's meeting", r.s === 200, { s: r.s });

  // bad values are ignored
  r = await call('admin', 'PATCH', `/api/employees/${EMP}`, { canManageCalendar: 'no' });
  check('E16', 'A non true/false value does not change the access', r.s === 200 && (await flag(EMP)) === true, { s: r.s });
  r = await call('admin', 'PATCH', `/api/employees/${EMP}`, { name: 'Alex Miller (Employee)' });
  check('E17', 'Saving other fields keeps the access', r.s === 200 && (await flag(EMP)) === true, { s: r.s });

  // temp employee: string "true" ignored on create, deactivate/reactivate keeps it, role changes
  r = await call('admin', 'POST', '/api/employees', { name: 'QA Cal Edge', email: `qa-cal-edge-${Date.now()}@clienthub.local`, password: 'Qa-test-pass-123', role: 'EMPLOYEE', canManageCalendar: 'true', assignedClientIds: [] });
  let u = await p.user.findFirst({ where: { name: 'QA Cal Edge' }, orderBy: { createdAt: 'desc' } }); users.push(u.id);
  check('E18', 'Create with "true" as text does not grant access', u.canManageCalendar === false, { s: r.s });
  await call('admin', 'PATCH', `/api/employees/${u.id}`, { canManageCalendar: true });
  await call('admin', 'PATCH', `/api/employees/${u.id}`, { isActive: false });
  await call('admin', 'PATCH', `/api/employees/${u.id}`, { isActive: true });
  check('E19', 'Deactivate then reactivate keeps the access', (await flag(u.id)) === true);
  await call('admin', 'PATCH', `/api/employees/${u.id}`, { role: 'ADMIN' });
  r = await call('admin', 'GET', '/api/employees');
  check('E20', 'Made admin: shown with calendar access', r.b.employees.find((e) => e.id === u.id).canManageCalendar === true);
  await call('admin', 'PATCH', `/api/employees/${u.id}`, { role: 'EMPLOYEE', canManageCalendar: false });
  r = await call('admin', 'GET', '/api/employees');
  check('E21', 'Back to employee with the box unticked: no access', r.b.employees.find((e) => e.id === u.id).canManageCalendar === false && (await flag(u.id)) === false);

  // admin created without the flag can still create meetings
  r = await call('admin', 'POST', '/api/employees', { name: 'QA Cal Admin', email: `qa-cal-admin-${Date.now()}@clienthub.local`, password: 'Qa-test-pass-123', role: 'ADMIN', assignedClientIds: [] });
  u = await p.user.findFirst({ where: { name: 'QA Cal Admin' }, orderBy: { createdAt: 'desc' } }); users.push(u.id);
  check('E22', 'A new admin is stored without the flag but listed with access', u.canManageCalendar === false && (await call('admin', 'GET', '/api/employees')).b.employees.find((e) => e.id === u.id).canManageCalendar === true);

  const logs = await p.auditLog.findMany({ where: { entityId: EMP }, orderBy: { createdAt: 'desc' }, take: 10 });
  check('E23', 'Audit log records access changes', logs.some((l) => /canManageCalendar/.test(l.details || '')), logs.length);

  // removing access while the employee has the page open: the server refuses with a clear message
  await call('admin', 'PATCH', `/api/employees/${EMP}`, { canManageCalendar: false });
  r = await call('emp', 'POST', '/api/events', ev('[QA] stale page', { projectId: PROJ }));
  check('E24', 'Access removed: create refused with a readable message', r.s === 403 && /calendar access/i.test(r.b.error || ''), r.b);
  r = await call('emp', 'GET', '/api/auth/me');
  check('E25', 'Access removed: /api/auth/me reflects it', r.b.user.canManageCalendar === false);

  await p.eventAttendee.deleteMany({ where: { eventId: { in: made.filter(Boolean) } } }).catch(() => {});
  await p.event.deleteMany({ where: { id: { in: made.filter(Boolean) } } }).catch(() => {});
  await p.auditLog.deleteMany({ where: { userId: { in: users } } }).catch(() => {});
  await p.user.deleteMany({ where: { id: { in: users } } }).catch((e) => console.log('cleanup', e.message));
  await done(__dirname + '/../results/calaccess2.results.json');
})().catch(async (e) => { console.error('CRASH', e); process.exit(1); });
