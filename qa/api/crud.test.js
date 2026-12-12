// Full CRUD + access matrix for Admin / Employee (assigned + unassigned) / other account / signed out.
// All data is created with a [QA] prefix and .local emails, and removed at the end.
const { call, p, check, raw, done } = require('./lib');

const startTime = new Date();
const created = { clients: [], users: [] };
const ok = (r) => r.s >= 200 && r.s < 300;
const denied = (r) => r.s === 403 || r.s === 404;
const idOf = (b) => {
  if (!b || typeof b !== 'object') return null;
  if (b.id) return b.id;
  for (const v of Object.values(b)) if (v && typeof v === 'object' && !Array.isArray(v) && v.id) return v.id;
  return null;
};
const ids = (list) => (list || []).map((x) => x.id);
const EMP = 'user-employee-alpha';
const EMP2 = 'fda34816-3a0c-488a-acac-3a7f91401d80';

(async () => {
  // ---------------- Fixtures ----------------
  let r = await call('admin', 'POST', '/api/clients', { name: '[QA] CRUD Assigned', company: 'QA A', email: 'qa-crud-a@clienthub.local', assignedUserIds: [EMP] });
  check('CL1', 'Admin creates a client (with an assigned employee)', ok(r) && idOf(r.b), r);
  const A = idOf(r.b); created.clients.push(A);
  r = await call('admin', 'POST', '/api/clients', { name: '[QA] CRUD Unassigned', email: 'qa-crud-b@clienthub.local' });
  check('CL2', 'Admin creates a client without a company and without assignees', ok(r) && idOf(r.b), r);
  const B = idOf(r.b); created.clients.push(B);

  // ---------------- Clients ----------------
  r = await call('admin', 'GET', '/api/clients');
  check('CL3', 'Admin client list includes both clients', ok(r) && ids(r.b.clients).includes(A) && ids(r.b.clients).includes(B), r.s);
  r = await call('admin', 'GET', `/api/clients/${A}`);
  check('CL4', 'Admin reads a client by id', ok(r), r.s);
  r = await call('admin', 'PATCH', `/api/clients/${A}`, { phone: '+1 555 0100', notes: '[QA] updated' });
  check('CL5', 'Admin updates a client', ok(r), r);
  r = await call('emp', 'GET', '/api/clients');
  check('CL6', 'Employee list shows only assigned clients', ok(r) && ids(r.b.clients).includes(A) && !ids(r.b.clients).includes(B), ids(r.b?.clients));
  r = await call('emp', 'GET', `/api/clients/${A}`);
  check('CL7', 'Employee cannot open client details (Admin only)', r.s === 404, r.s);
  r = await call('emp', 'GET', `/api/clients/${B}`);
  check('CL8', 'Employee gets 404 for a client not assigned to them', r.s === 404, r.s);
  r = await call('emp', 'POST', '/api/clients', { name: '[QA] emp-created', email: 'qa-x@clienthub.local' });
  if (ok(r)) created.clients.push(idOf(r.b));
  check('CL9', 'Employee cannot create clients', denied(r), r.s);
  r = await call('emp', 'PATCH', `/api/clients/${A}`, { name: 'hijacked' });
  check('CL10', 'Employee cannot edit even an assigned client', denied(r), r.s);
  r = await call('emp', 'PATCH', `/api/clients/${A}`, { assignedUserIds: [EMP, EMP2] });
  check('CL11', 'Employee cannot change client assignments', denied(r), r.s);
  r = await call('emp', 'DELETE', `/api/clients/${A}`);
  check('CL12', 'Employee cannot delete clients', denied(r), r.s);
  r = await call('emp2', 'GET', `/api/clients/${A}`);
  check('CL13', 'An unassigned employee gets 404 for the client', r.s === 404, r.s);
  r = await call('beta', 'GET', `/api/clients/${A}`);
  check('CL14', 'Another account gets 404 for the client', r.s === 404, r.s);
  r = await call('beta', 'PATCH', `/api/clients/${A}`, { name: 'x' });
  check('CL15', 'Another account cannot edit the client', denied(r), r.s);
  r = await call('beta', 'DELETE', `/api/clients/${A}`);
  check('CL16', 'Another account cannot delete the client', denied(r), r.s);
  r = await call('beta', 'GET', '/api/clients');
  check('CL17', "Another account's list does not contain our clients", ok(r) && !ids(r.b.clients).includes(A), r.s);

  // ---------------- Projects ----------------
  r = await call('admin', 'POST', '/api/projects', { clientId: A, name: '[QA] Project A', stage: 'DISCOVERY', budgetHours: 10 });
  check('PR1', 'Admin creates a project', ok(r) && idOf(r.b), r);
  const PA = idOf(r.b);
  r = await call('admin', 'POST', '/api/projects', { clientId: B, name: '[QA] Project B' });
  const PB = idOf(r.b);
  r = await call('admin', 'GET', `/api/projects/${PA}`);
  check('PR2', 'Admin reads a project', ok(r), r.s);
  r = await call('admin', 'PATCH', `/api/projects/${PA}`, { stage: 'IN_PROGRESS', description: '[QA] desc' });
  check('PR3', 'Admin updates a project stage', ok(r), r);
  r = await call('admin', 'PATCH', `/api/projects/${PA}`, { stage: 'AWAITING_REVIEW' });
  check('PR4', 'Awaiting review is refused without a staging URL', r.s === 400, r.s);
  r = await call('emp', 'GET', '/api/projects');
  check('PR5', 'Employee project list shows only assigned clients\' projects', ok(r) && ids(r.b.projects).includes(PA) && !ids(r.b.projects).includes(PB), r.s);
  r = await call('emp', 'GET', `/api/projects/${PA}`);
  check('PR6', 'Employee can open an assigned project', ok(r), r.s);
  r = await call('emp', 'GET', `/api/projects/${PB}`);
  check('PR7', 'Employee gets 404 for an unassigned project', r.s === 404, r.s);
  r = await call('emp', 'POST', '/api/projects', { clientId: A, name: '[QA] emp project' });
  check('PR8', 'Employee cannot create projects', denied(r), r.s);
  r = await call('emp', 'PATCH', `/api/projects/${PA}`, { name: 'hijacked' });
  check('PR9', 'Employee cannot edit projects', denied(r), r.s);
  r = await call('emp', 'DELETE', `/api/projects/${PA}`);
  check('PR10', 'Employee cannot delete projects', denied(r), r.s);
  r = await call('beta', 'GET', `/api/projects/${PA}`);
  check('PR11', 'Another account gets 404 for the project', r.s === 404, r.s);
  r = await call('beta', 'DELETE', `/api/projects/${PA}`);
  check('PR12', 'Another account cannot delete the project', denied(r), r.s);

  // Sub-projects
  r = await call('admin', 'POST', `/api/projects/${PA}/sub-projects`, { name: '[QA] Sub 1' });
  check('SP1', 'Admin creates a sub-project', ok(r) && idOf(r.b), r);
  const SP = idOf(r.b);
  r = await call('admin', 'PATCH', `/api/projects/${PA}/sub-projects/${SP}`, { name: '[QA] Sub 1 renamed' });
  check('SP2', 'Admin updates a sub-project', ok(r), r.s);
  r = await call('emp', 'GET', `/api/projects/${PA}/sub-projects`);
  check('SP3', 'Employee can list sub-projects of an assigned project', ok(r), r.s);
  r = await call('emp', 'GET', `/api/projects/${PB}/sub-projects`);
  check('SP4', 'Employee gets 404 for sub-projects of an unassigned project', r.s === 404, r.s);
  r = await call('emp', 'POST', `/api/projects/${PA}/sub-projects`, { name: '[QA] emp sub' });
  check('SP5', 'Employee cannot create sub-projects', denied(r), r.s);
  r = await call('emp', 'PATCH', `/api/projects/${PA}/sub-projects/${SP}`, { name: 'x' });
  check('SP6', 'Employee cannot edit sub-projects', denied(r), r.s);
  r = await call('emp', 'DELETE', `/api/projects/${PA}/sub-projects/${SP}`);
  check('SP7', 'Employee cannot delete sub-projects', denied(r), r.s);
  r = await call('beta', 'PATCH', `/api/projects/${PA}/sub-projects/${SP}`, { name: 'x' });
  check('SP8', 'Another account cannot edit the sub-project', denied(r), r.s);
  r = await call('admin', 'DELETE', `/api/projects/${PA}/sub-projects/${SP}`);
  check('SP9', 'Admin deletes a sub-project', ok(r), r.s);

  // Status updates
  r = await call('admin', 'POST', `/api/projects/${PA}/updates`, { title: '[QA] Update', body: 'Progress', notifyClient: false });
  check('SU1', 'Admin posts a status update', ok(r), r);
  r = await call('emp', 'POST', `/api/projects/${PB}/updates`, { title: '[QA] x', body: 'x', notifyClient: false });
  check('SU2', 'Employee cannot post updates on an unassigned project', r.s === 404, r.s);
  r = await call('beta', 'POST', `/api/projects/${PA}/updates`, { title: '[QA] x', body: 'x' });
  check('SU3', 'Another account cannot post updates', denied(r), r.s);
  const empUpdate = await call('emp', 'POST', `/api/projects/${PA}/updates`, { title: '[QA] emp update', body: 'x', notifyClient: false });

  // ---------------- Calendar events ----------------
  const st = new Date(Date.now() + 3 * 864e5); const en = new Date(st.getTime() + 3600e3);
  r = await call('admin', 'POST', '/api/events', { title: '[QA] Admin meeting', startTime: st.toISOString(), endTime: en.toISOString(), clientId: A, projectId: PA, employeeIds: [EMP] });
  check('EV1', 'Admin creates an event', ok(r) && idOf(r.b), r);
  const EA = idOf(r.b);
  r = await call('admin', 'PUT', `/api/events/${EA}`, { title: '[QA] Admin meeting (moved)' });
  check('EV2', 'Admin edits an event', ok(r), r.s);
  r = await call('emp', 'GET', '/api/events');
  check('EV3', 'Employee sees the event on an assigned client', ok(r) && ids(r.b.events).includes(EA), r.s);
  r = await call('emp', 'PUT', `/api/events/${EA}`, { title: 'hijack' });
  check('EV4', "Employee cannot edit someone else's event", r.s === 403, r.s);
  r = await call('emp', 'DELETE', `/api/events/${EA}`);
  check('EV5', "Employee cannot delete someone else's event", r.s === 403, r.s);
  r = await call('emp', 'POST', '/api/events', { title: '[QA] Emp meeting (no access)', startTime: st.toISOString(), endTime: en.toISOString(), clientId: A, projectId: PA });
  check('EV6a', 'Employee without calendar access cannot create a meeting', r.s === 403, r.s);
  await call('admin', 'PATCH', '/api/employees/user-employee-alpha', { canManageCalendar: true });
  r = await call('emp', 'POST', '/api/events', { title: '[QA] Emp meeting', startTime: st.toISOString(), endTime: en.toISOString(), clientId: A, projectId: PA });
  check('EV6', 'Employee creates an event for an assigned client', ok(r) && idOf(r.b), r);
  const EE = idOf(r.b);
  r = await call('emp', 'PUT', `/api/events/${EE}`, { title: '[QA] Emp meeting (moved)' });
  check('EV7', 'Employee edits their own event', ok(r), r.s);
  r = await call('emp', 'POST', '/api/events', { title: '[QA] Emp on B', startTime: st.toISOString(), endTime: en.toISOString(), clientId: B, projectId: PB });
  const EB = idOf(r.b);
  check('EV8', 'Employee cannot create an event for an unassigned client', denied(r), r.s);
  r = await call('beta', 'POST', '/api/events', { title: '[QA] Beta on alpha client', startTime: st.toISOString(), endTime: en.toISOString(), clientId: A });
  const EBETA = idOf(r.b); if (EBETA) await p.event.deleteMany({ where: { id: EBETA } });
  check('EV14', "Another account cannot create an event linked to this account's client", r.s === 404, r.s);
  r = await call('beta', 'POST', '/api/projects', { clientId: A, name: '[QA] beta project' });
  const PBETA = idOf(r.b); if (PBETA) await p.project.deleteMany({ where: { id: PBETA } });
  check('PR14', "Another account cannot create a project under this account's client", denied(r), r.s);
  r = await call('emp2', 'GET', '/api/events');
  check('EV9', 'An unassigned employee does not see the client event', ok(r) && !ids(r.b.events).includes(EA), r.s);
  r = await call('beta', 'PUT', `/api/events/${EA}`, { title: 'x' });
  check('EV10', 'Another account cannot edit the event', denied(r), r.s);
  r = await call('beta', 'GET', '/api/events');
  check('EV11', "Another account's calendar does not contain the event", ok(r) && !ids(r.b.events).includes(EA), r.s);
  r = await call('emp', 'DELETE', `/api/events/${EE}`);
  check('EV12', 'Employee deletes their own event', ok(r), r.s);
  await p.user.update({ where: { id: 'user-employee-alpha' }, data: { canManageCalendar: false } });
  r = await call('admin', 'DELETE', `/api/events/${EA}`);
  check('EV13', 'Admin deletes an event', ok(r), r.s);
  if (EB) await p.event.deleteMany({ where: { id: EB } });

  // ---------------- Time entries ----------------
  r = await call('emp', 'POST', '/api/time', { action: 'MANUAL', projectId: PA, description: '[QA] manual', startedAt: new Date(Date.now() - 2 * 3600e3).toISOString(), durationSeconds: 1800 });
  check('TI1', 'Employee adds manual time on an assigned project', ok(r), r);
  r = await call('emp', 'POST', '/api/time', { action: 'MANUAL', projectId: PB, description: '[QA] manual', startedAt: new Date(Date.now() - 2 * 3600e3).toISOString(), durationSeconds: 1800 });
  check('TI2', 'Employee cannot log time on an unassigned project', denied(r), r.s);
  r = await call('emp', 'POST', '/api/time', { action: 'START', projectId: PB, description: '[QA]', screenShared: true });
  if (ok(r)) await call('emp', 'POST', '/api/time', { action: 'STOP' });
  check('TI3', 'Employee cannot start a timer on an unassigned project', denied(r), r.s);
  r = await call('emp', 'GET', `/api/time?allDates=true&userId=user-admin-alpha`);
  check('TI4', "Employee asking for the Admin's entries only gets their own", ok(r) && r.b.entries.every((e) => e.userId === EMP), r.s);
  r = await call('admin', 'GET', `/api/time?allDates=true&projectId=${PA}`);
  check('TI5', "Admin sees the employee's entry", ok(r) && r.b.entries.some((e) => e.userId === EMP && e.description === '[QA] manual'), r.s);
  r = await call('beta', 'GET', `/api/time?allDates=true&projectId=${PA}`);
  check('TI6', "Another account sees none of this project's time", ok(r) && r.b.entries.length === 0, r.s);
  r = await call('beta', 'POST', '/api/time', { action: 'MANUAL', projectId: PA, description: '[QA]', startedAt: new Date(Date.now() - 2 * 3600e3).toISOString(), durationSeconds: 60 });
  check('TI7', "Another account cannot log time on this project", denied(r), r.s);

  // ---------------- Proposals ----------------
  r = await call('admin', 'POST', '/api/proposals', { clientId: A, projectId: PA, title: '[QA] CRUD Proposal', contentHtml: '<p>Scope</p>' });
  check('PP1', 'Admin creates a proposal', ok(r) && idOf(r.b), r);
  const PP = idOf(r.b);
  r = await call('admin', 'GET', `/api/proposals/${PP}`);
  check('PP2', 'Admin reads a proposal', ok(r), r.s);
  r = await call('admin', 'PATCH', `/api/proposals/${PP}`, { title: '[QA] CRUD Proposal v2', contentHtml: '<p>Scope v2</p>' });
  check('PP3', 'Admin edits a draft proposal', ok(r), r);
  for (const [who, label] of [['emp', 'Employee'], ['beta', 'Another account']]) {
    r = await call(who, 'GET', '/api/proposals');
    check(`PP-${who}-list`, `${label} cannot list proposals (or sees none of ours)`, denied(r) || (ok(r) && !ids(r.b.proposals).includes(PP)), r.s);
    r = await call(who, 'GET', `/api/proposals/${PP}`);
    check(`PP-${who}-get`, `${label} cannot open the proposal`, denied(r), r.s);
    r = await call(who, 'PATCH', `/api/proposals/${PP}`, { title: 'hijack' });
    check(`PP-${who}-edit`, `${label} cannot edit the proposal`, denied(r), r.s);
    r = await call(who, 'POST', '/api/proposals', { clientId: A, title: '[QA] x', contentHtml: '<p>x</p>' });
    check(`PP-${who}-create`, `${label} cannot create a proposal for this client`, denied(r), r.s);
    r = await call(who, 'DELETE', '/api/proposals', { ids: [PP] });
    const still = await p.proposal.findUnique({ where: { id: PP } });
    check(`PP-${who}-del`, `${label} cannot delete the proposal`, !!still, r.s);
    r = await raw('GET', `/api/proposals/${PP}/pdf`, { cookie: who });
    check(`PP-${who}-pdf`, `${label} cannot download the proposal PDF`, denied(r), r.s);
  }
  r = await call('admin', 'DELETE', '/api/proposals', { ids: [PP] });
  check('PP4', 'Admin deletes a proposal', ok(r) && !(await p.proposal.findUnique({ where: { id: PP } })), r);

  // ---------------- Invoices ----------------
  r = await call('admin', 'POST', '/api/invoices', { clientId: A, projectId: PA, items: [{ description: '[QA] item', quantity: 2, unitPriceCents: 5000 }] });
  check('IN1', 'Admin creates an invoice', ok(r) && idOf(r.b), r);
  const IV = idOf(r.b);
  r = await call('admin', 'GET', `/api/invoices/${IV}`);
  check('IN2', 'Admin reads an invoice', ok(r), r.s);
  // (Draft invoices are not edited in place in this app: they are deleted and rebuilt. No IN3.)
  for (const [who, label] of [['emp', 'Employee'], ['beta', 'Another account']]) {
    r = await call(who, 'GET', '/api/invoices');
    check(`IN-${who}-list`, `${label} cannot list invoices (or sees none of ours)`, denied(r) || (ok(r) && !ids(r.b.invoices).includes(IV)), r.s);
    r = await call(who, 'GET', `/api/invoices/${IV}`);
    check(`IN-${who}-get`, `${label} cannot open the invoice`, denied(r), r.s);
    r = await call(who, 'PATCH', `/api/invoices/${IV}`, { action: 'PAY' });
    check(`IN-${who}-edit`, `${label} cannot change the invoice`, denied(r), r.s);
    r = await call(who, 'POST', '/api/invoices', { clientId: A, items: [{ description: 'x', quantity: 1, unitPriceCents: 1 }] });
    check(`IN-${who}-create`, `${label} cannot create an invoice for this client`, denied(r), r.s);
    r = await call(who, 'DELETE', '/api/invoices', { ids: [IV] });
    check(`IN-${who}-del`, `${label} cannot delete the invoice`, !!(await p.invoice.findUnique({ where: { id: IV } })), r.s);
    r = await call(who, 'DELETE', `/api/invoices/${IV}`);
    check(`IN-${who}-del2`, `${label} cannot delete the invoice by id`, denied(r) && !!(await p.invoice.findUnique({ where: { id: IV } })), r.s);
  }
  r = await call('admin', 'PATCH', `/api/invoices/${IV}`, { action: 'SEND' });
  check('IN4', 'Admin sends the invoice', ok(r), r.s);
  r = await call('admin', 'PATCH', `/api/invoices/${IV}`, { items: [{ description: 'changed', quantity: 1, unitPriceCents: 1 }] });
  check('IN5', 'A sent invoice cannot be edited', !ok(r), r.s);
  r = await call('admin', 'PATCH', `/api/invoices/${IV}`, { action: 'PAY' });
  check('IN6', 'Admin marks the invoice paid', ok(r), r);
  r = await call('admin', 'DELETE', `/api/invoices/${IV}`);
  const paidStill = await p.invoice.findUnique({ where: { id: IV } });
  check('IN7', 'A paid invoice cannot be deleted (409) - numbers stay gapless', r.s === 409 && !!paidStill, { s: r.s, exists: !!paidStill });
  r = await call('admin', 'DELETE', '/api/invoices', { ids: [IV] });
  check('IN9', 'Bulk delete keeps sent/paid invoices and reports them as skipped', ok(r) && r.b.count === 0 && r.b.skipped === 1 && !!(await p.invoice.findUnique({ where: { id: IV } })), r.b);
  r = await call('admin', 'POST', '/api/invoices', { clientId: A, items: [{ description: '[QA] draft2', quantity: 1, unitPriceCents: 100 }] });
  const IV2 = idOf(r.b);
  r = await call('admin', 'DELETE', `/api/invoices/${IV2}`);
  check('IN8', 'Admin deletes a draft invoice', ok(r) && !(await p.invoice.findUnique({ where: { id: IV2 } })), r);

  // ---------------- Employees ----------------
  r = await call('admin', 'POST', '/api/employees', { name: '[QA] New Employee', email: 'qa-new-emp@clienthub.local', password: 'QaTempPass#2026', role: 'EMPLOYEE', assignedClientIds: [A] });
  check('EM1', 'Admin creates an employee (with a client assignment)', ok(r) && idOf(r.b), r);
  const NE = idOf(r.b); if (NE) created.users.push(NE);
  r = await call('admin', 'GET', '/api/employees');
  check('EM2', 'Admin lists employees with emails', ok(r) && r.b.employees.some((e) => e.id === NE && e.email), r.s);
  r = await call('admin', 'PATCH', `/api/employees/${NE}`, { name: '[QA] Renamed Employee', assignedClientIds: [A, B] });
  check('EM3', 'Admin edits an employee and their assignments', ok(r), r);
  r = await call('admin', 'POST', '/api/employees', { name: '[QA] Dup', email: 'qa-new-emp@clienthub.local', password: 'QaTempPass#2026', role: 'EMPLOYEE' });
  check('EM4', 'A duplicate email is refused', !ok(r), r.s);
  r = await call('emp', 'GET', '/api/employees');
  check('EM5', 'Employee only gets a minimal teammate list (no emails, no clients)', ok(r) && r.b.employees.every((e) => !('email' in e)) && (r.b.clients || []).length === 0, r.s);
  r = await call('emp', 'POST', '/api/employees', { name: '[QA] x', email: 'qa-x2@clienthub.local', password: 'QaTempPass#2026', role: 'ADMIN' });
  const escalated = idOf(r.b); if (escalated) created.users.push(escalated);
  check('EM6', 'Employee cannot create users', denied(r), r.s);
  r = await call('emp', 'PATCH', `/api/employees/${EMP}`, { role: 'ADMIN' });
  const empRole = (await p.user.findUnique({ where: { id: EMP }, select: { role: true } })).role;
  check('EM7', 'Employee cannot promote themselves to Admin', denied(r) && empRole === 'EMPLOYEE', { s: r.s, empRole });
  r = await call('emp', 'PATCH', `/api/employees/${NE}`, { isActive: false });
  check('EM8', 'Employee cannot deactivate a teammate', denied(r), r.s);
  r = await call('emp', 'DELETE', `/api/employees/${NE}`);
  check('EM9', 'Employee cannot delete a teammate', denied(r), r.s);
  r = await call('emp', 'PATCH', '/api/auth/profile', { role: 'ADMIN', accountId: 'account-beta', email: 'stolen@clienthub.local' });
  const meNow = await p.user.findUnique({ where: { id: EMP }, select: { role: true, accountId: true, email: true } });
  check('EM10', 'Profile update cannot change role, account or login email', meNow.role === 'EMPLOYEE' && meNow.accountId === 'account-alpha' && meNow.email === 'employee@clienthub.local', meNow);
  r = await call('beta', 'PATCH', `/api/employees/${NE}`, { name: 'x' });
  check('EM11', "Another account cannot edit this account's employee", denied(r), r.s);
  r = await call('beta', 'DELETE', `/api/employees/${NE}`);
  check('EM12', "Another account cannot delete this account's employee", denied(r), r.s);
  r = await call('admin', 'PATCH', `/api/employees/${NE}`, { isActive: false });
  check('EM13', 'Admin deactivates an employee', ok(r), r.s);
  r = await call('admin', 'PATCH', `/api/employees/user-admin-alpha`, { role: 'EMPLOYEE' });
  const adminRole = (await p.user.findUnique({ where: { id: 'user-admin-alpha' }, select: { role: true } })).role;
  if (adminRole !== 'ADMIN') await p.user.update({ where: { id: 'user-admin-alpha' }, data: { role: 'ADMIN' } });
  check('EM14', 'The only Admin cannot demote themselves (account keeps an Admin)', r.s === 409 && adminRole === 'ADMIN', { s: r.s, adminRole });
  r = await call('admin', 'PATCH', `/api/employees/${NE}`, { role: 'SUPERUSER' });
  check('EM16', 'An unknown role is refused', r.s === 400, r.s);
  r = await call('admin', 'PATCH', '/api/employees/user-admin-alpha', { isActive: false });
  const adminActive = (await p.user.findUnique({ where: { id: 'user-admin-alpha' }, select: { isActive: true } })).isActive;
  if (!adminActive) await p.user.update({ where: { id: 'user-admin-alpha' }, data: { isActive: true } });
  check('EM17', 'The only Admin cannot deactivate themselves', r.s === 409 && adminActive, { s: r.s, adminActive });
  r = await call('admin', 'DELETE', `/api/employees/${NE}`);
  check('EM15', 'Admin deletes (removes) an employee', ok(r), r);

  // ---------------- Settings / Office timings / Mail / Screenshots / Alerts ----------------
  const settingsBefore = await call('admin', 'GET', '/api/settings');
  check('ST1', 'Admin reads settings', ok(settingsBefore), settingsBefore.s);
  r = await call('emp', 'GET', '/api/settings');
  check('ST2', 'Employee cannot read agency settings', denied(r), r.s);
  r = await call('emp', 'PATCH', '/api/settings', { name: 'Hijacked Agency' });
  check('ST3', 'Employee cannot change agency settings', denied(r), r.s);
  r = await call('emp', 'POST', '/api/settings', { name: 'x', email: 'qa-x3@clienthub.local', password: 'QaTempPass#2026', role: 'ADMIN' });
  const viaSettings = idOf(r.b); if (viaSettings) created.users.push(viaSettings);
  check('ST4', 'Employee cannot create users through settings', denied(r), r.s);
  r = await call('emp', 'DELETE', '/api/settings?field=logoUrl');
  check('ST5', 'Employee cannot delete the agency logo', denied(r), r.s);
  r = await call('emp', 'GET', '/api/settings/branding');
  check('ST6', 'Employee can read public branding (name/logo for the sidebar)', ok(r) && !JSON.stringify(r.b).includes('smtp'), r.s);
  r = await call('beta', 'GET', '/api/settings');
  check('ST7', "Another account's settings are its own", ok(r) && JSON.stringify(r.b) !== JSON.stringify(settingsBefore.b), r.s);

  const otBefore = await call('admin', 'GET', '/api/office-timings');
  r = await call('emp', 'GET', '/api/office-timings');
  check('OT1', 'Employee can read office timings (needed for the timer)', ok(r), r.s);
  r = await call('emp', 'PUT', '/api/office-timings', otBefore.b.schedule || otBefore.b);
  check('OT2', 'Employee cannot change office timings', denied(r), r.s);
  r = await call('emp', 'POST', '/api/office-timings/cutoff-trigger', {});
  check('OT3', 'Employee cannot trigger the office cutoff', denied(r), r.s);

  for (const [m, path, body] of [
    ['GET', '/api/mail/settings'], ['PUT', '/api/mail/settings', { recipients: [] }], ['GET', '/api/mail/audit'],
    ['POST', '/api/mail/send-now', {}], ['POST', '/api/mail/generate-report', {}], ['POST', '/api/mail/send-report', {}],
    ['POST', '/api/mail/test-connection', {}], ['GET', '/api/notifications/alerts'], ['POST', '/api/notifications/alerts', {}],
    ['DELETE', '/api/notifications/alerts'], ['PUT', '/api/screenshots/settings', { enabled: false }], ['POST', '/api/screenshots/cleanup', {}],
    ['GET', '/api/screenshots/backup'], ['POST', '/api/screenshots/backup', {}], ['DELETE', '/api/screenshots', { ids: [] }],
    ['POST', '/api/background/run', {}],
  ]) {
    r = await call('emp', m, path, body);
    check(`AD ${m} ${path}`, `Employee is refused ${m} ${path}`, r.s === 401 || denied(r), r.s);
  }
  r = await call('emp', 'GET', '/api/screenshots?userId=user-admin-alpha&all=true');
  check('SS1', "Employee cannot see other people's screenshots", ok(r) ? (r.b.screenshots || r.b.records || []).every((x) => !x.userId || x.userId === EMP) : denied(r), r.s);

  // ---------------- Chat ----------------
  r = await call('emp', 'GET', `/api/chat/messages?conversationId=${A}`);
  check('CH1', 'Employee can open the chat of an assigned client', ok(r), r.s);
  r = await call('emp', 'GET', `/api/chat/messages?conversationId=${B}`);
  check('CH2', 'Employee cannot open the chat of an unassigned client', denied(r), r.s);
  r = await call('emp', 'POST', '/api/chat/messages', { conversationId: B, content: '[QA] x' });
  check('CH3', 'Employee cannot post in an unassigned client chat', denied(r), r.s);
  r = await call('admin', 'POST', '/api/chat/messages', { conversationId: B, content: '[QA] hello B' });
  check('CH4', 'Admin posts in a client chat (client has no company)', ok(r), r);
  const msgB = idOf(r.b);
  r = await call('emp', 'PATCH', '/api/chat/messages', { messageId: msgB, newContent: 'hijack' });
  const msgNow = msgB && (await p.message.findUnique({ where: { id: msgB } }));
  check('CH5', "Employee cannot edit someone else's message", !ok(r) && msgNow && msgNow.content === '[QA] hello B', { s: r.s });
  r = await call('emp', 'DELETE', '/api/chat/messages', { messageId: msgB });
  check('CH6', "Employee cannot delete someone else's message", denied(r) || r.s === 400, r.s);
  r = await call('beta', 'GET', `/api/chat/messages?conversationId=${A}`);
  check('CH7', "Another account cannot open this client's chat", denied(r), r.s);

  // ---------------- Signed out ----------------
  for (const path of ['/api/clients', '/api/projects', '/api/events', '/api/time', '/api/proposals', '/api/invoices', '/api/employees', '/api/settings', '/api/office-timings', '/api/mail/settings', '/api/screenshots', '/api/chat/conversations', `/api/clients/${A}`, `/api/projects/${PA}`]) {
    r = await call(null, 'GET', path);
    check(`NA ${path}`, `Signed-out request to ${path} is refused`, r.s === 401 || r.s === 403, r.s);
  }
  r = await call(null, 'POST', '/api/clients', { name: '[QA] anon', email: 'qa-anon@clienthub.local' });
  check('NA-post', 'Signed-out user cannot create a client', r.s === 401 || r.s === 403, r.s);

  // ---------------- Staff pages (server-rendered previews) ----------------
  const inv3 = await p.invoice.findUnique({ where: { id: IV } });
  for (const [who, path] of [['emp', `/invoices/${IV}/preview`], ['emp2', `/invoices/${IV}/preview`]]) {
    r = await raw('GET', path, { cookie: who });
    check(`PG ${who} ${path}`, `${who} gets no invoice data from the staff preview URL`, !r.buf.toString().includes(inv3.invoiceNumberDisplay || '[QA] item'), r.s);
  }

  // ---------------- Clean-up deletions (admin delete flows) ----------------
  r = await call('admin', 'DELETE', `/api/projects/${PB}`);
  check('PR13', 'Admin deletes a project', ok(r), r);
  r = await call('admin', 'DELETE', `/api/clients/${B}`);
  check('CL18', 'Admin deletes a client', ok(r), r);
  void empUpdate;
  global.__empUpdate = empUpdate;
})()
  .catch((e) => console.error('CRASH', e))
  .finally(async () => {
    const u = global.__empUpdate;
    if (u) console.log(`NOTE  Employee posting a status update on an assigned project -> ${u.s}`);
    for (const clientId of created.clients.filter(Boolean)) {
      const projs = await p.project.findMany({ where: { clientId }, select: { id: true } });
      const pids = projs.map((x) => x.id);
      const invs = await p.invoice.findMany({ where: { clientId }, select: { id: true } });
      await p.invoiceItem.deleteMany({ where: { invoiceId: { in: invs.map((i) => i.id) } } });
      await p.payment.deleteMany({ where: { invoiceId: { in: invs.map((i) => i.id) } } });
      await p.invoice.deleteMany({ where: { clientId } });
      await p.proposal.deleteMany({ where: { clientId } });
      await p.message.deleteMany({ where: { clientId } });
      await p.messageRead.deleteMany({ where: { clientId } });
      await p.event.deleteMany({ where: { clientId } }).catch(() => {});
      await p.timeEntry.deleteMany({ where: { projectId: { in: pids } } });
      await p.statusUpdate.deleteMany({ where: { projectId: { in: pids } } });
      await p.subProject.deleteMany({ where: { projectId: { in: pids } } }).catch(() => {});
      await p.project.deleteMany({ where: { clientId } });
      await p.clientAssignment.deleteMany({ where: { clientId } });
      await p.client.deleteMany({ where: { id: clientId } });
    }
    await p.event.deleteMany({ where: { title: { startsWith: '[QA]' } } }).catch(() => {});
    await p.timeEntry.deleteMany({ where: { description: '[QA] manual' } });
    for (const id of created.users) { await p.clientAssignment.deleteMany({ where: { userId: id } }); await p.user.deleteMany({ where: { id } }).catch(() => {}); }
    await p.user.deleteMany({ where: { email: { in: ['qa-new-emp@clienthub.local', 'qa-x2@clienthub.local', 'qa-x3@clienthub.local'] } } }).catch((e) => console.log('user cleanup', e.message));
    const n = await p.notification.deleteMany({ where: { createdAt: { gte: startTime }, recipientEmail: { endsWith: '.local' } } });
    console.log('cleanup done; removed', n.count, '.local notifications');
    await done(__dirname + '/../results/crud.results.json');
  });
