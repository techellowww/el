// Areas the other suites did not cover: invoice maths and validation, payments, status rules, double billing,
// reports and mail log per company, manual time rules, screenshots, failed-email alerts, settings and office
// timings persistence, profile and password change, injection. Runs on the QA copy only.
const { call, p, check, raw, done, sleep } = require('./lib');
const B = 'http://localhost:3100';
const C = 'client-bright-bakery', P = 'proj-bakery-redesign', ALPHA = 'account-alpha', BETA = 'account-beta';
const E1 = 'fda34816-3a0c-488a-acac-3a7f91401d80';
const login = async (email, password) => {
  const r = await fetch(B + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
  return r.status;
};

(async () => {
  if ((await p.$queryRawUnsafe('select current_database() d'))[0].d !== 'el_app_qa') throw new Error('wrong db');
  await p.timeEntry.updateMany({ where: { isRunning: true }, data: { isRunning: false, stoppedAt: new Date() } });
  const invCount = () => p.invoice.count({ where: { accountId: ALPHA } });
  const mk = (items, extra = {}) => call('admin', 'POST', '/api/invoices', { clientId: C, projectId: P, items, ...extra });

  // ---------------- Invoices: maths and validation
  let r = await mk([{ description: '[QA] Design', quantity: 2, unitPriceCents: 15000 }, { description: '[QA] Hosting', quantity: 1, unitPriceCents: 2550 }]);
  const inv = r.b.invoice;
  const dbInv = inv && (await p.invoice.findUnique({ where: { id: inv.id }, include: { items: true } }));
  check('IV1', 'Totals: 2 x 150.00 + 1 x 25.50 = 325.50, saved the same in the database', r.s === 200 && dbInv.subtotalCents === 32550 && dbInv.totalCents === 32550 && dbInv.taxCents === 0 && dbInv.items.map((i) => i.totalCents).sort((a, b) => a - b).join() === '2550,30000' && dbInv.status === 'DRAFT' && dbInv.invoiceNumber === null, { s: r.s, sub: dbInv?.subtotalCents });

  const refused = async (id, name, items, extra) => {
    const before = await invCount();
    const x = await mk(items, extra);
    const msg = String(x.b?.error || '');
    check(id, name, x.s === 400 && (await invCount()) === before && !/Cannot read|undefined|prisma|invocation/i.test(msg), { s: x.s, error: msg.slice(0, 160) });
  };
  await refused('IV2', 'Negative price is refused and nothing is saved', [{ description: '[QA] Refund?', quantity: 1, unitPriceCents: -5000 }]);
  await refused('IV3', 'Fractional cents are refused', [{ description: '[QA] Odd', quantity: 1, unitPriceCents: 10.5 }]);
  await refused('IV4', 'A line without a description is refused with a clear message', [{ quantity: 1, unitPriceCents: 1000 }]);
  await refused('IV5', 'An invalid due date is refused', [{ description: '[QA] x', quantity: 1, unitPriceCents: 1000 }], { dueDate: 'not-a-date' });
  await refused('IV6', 'An absurdly large amount is refused (no database overflow)', [{ description: '[QA] Huge', quantity: 1000000000, unitPriceCents: 1000000000 }]);
  await refused('IV7', 'A negative quantity is refused', [{ description: '[QA] x', quantity: -3, unitPriceCents: 1000 }]);
  await refused('IV7b', 'A price that is not a number is refused', [{ description: '[QA] x', quantity: 1, unitPriceCents: 'abc' }]);
  r = await raw('POST', '/api/invoices', { cookie: 'admin', body: 'not json', headers: { 'Content-Type': 'application/json' } });
  check('IV8', 'A malformed request body gets 400, not a server error', r.s === 400, r.s);

  // ---------------- Status rules and payments
  r = await call('admin', 'PATCH', `/api/invoices/${inv.id}`, { action: 'PAY' });
  const afterDraftPay = await p.invoice.findUnique({ where: { id: inv.id }, include: { payments: true } });
  check('IV9', 'A draft cannot be marked paid (it has no invoice number yet)', r.s === 400 && afterDraftPay.status === 'DRAFT' && afterDraftPay.payments.length === 0, { s: r.s, status: afterDraftPay.status });

  const highest = (await p.invoice.findFirst({ where: { accountId: ALPHA, invoiceNumber: { not: null } }, orderBy: { invoiceNumber: 'desc' } }))?.invoiceNumber || 1000;
  r = await call('admin', 'PATCH', `/api/invoices/${inv.id}`, { action: 'SEND' });
  const sent = await p.invoice.findUnique({ where: { id: inv.id } });
  check('IV10', 'Sending gives the next invoice number and status SENT', r.s === 200 && sent.status === 'SENT' && sent.invoiceNumber === highest + 1, { s: r.s, n: sent.invoiceNumber, expected: highest + 1 });

  const pays = await Promise.all([1, 2, 3].map(() => call('admin', 'PATCH', `/api/invoices/${inv.id}`, { action: 'PAY' })));
  const paid = await p.invoice.findUnique({ where: { id: inv.id }, include: { payments: true } });
  check('IV11', 'Three "Mark paid" clicks at once record exactly one payment of the full amount', paid.status === 'PAID' && paid.payments.length === 1 && paid.payments[0].amountCents === 32550 && pays.filter((x) => x.s === 200).length === 1, { statuses: pays.map((x) => x.s), payments: paid.payments.length });

  r = await call('admin', 'PATCH', `/api/invoices/${inv.id}`, { action: 'VOID', voidReason: 'x' });
  check('IV12a', 'A paid invoice cannot be voided', r.s === 400 && (await p.invoice.findUnique({ where: { id: inv.id } })).status === 'PAID', r.s);
  const v = (await mk([{ description: '[QA] To void', quantity: 1, unitPriceCents: 1000 }])).b.invoice;
  await call('admin', 'PATCH', `/api/invoices/${v.id}`, { action: 'SEND' });
  r = await call('admin', 'PATCH', `/api/invoices/${v.id}`, { action: 'VOID', voidReason: '[QA] wrong amount' });
  const r2 = await call('admin', 'PATCH', `/api/invoices/${v.id}`, { action: 'PAY' });
  const r3 = await call('admin', 'PATCH', `/api/invoices/${v.id}`, { action: 'SEND' });
  const voided = await p.invoice.findUnique({ where: { id: v.id }, include: { payments: true } });
  check('IV12b', 'A void invoice cannot be paid or sent again', r.s === 200 && r2.s === 400 && r3.s === 400 && voided.status === 'VOID' && voided.payments.length === 0, { void: r.s, pay: r2.s, send: r3.s });
  r = await call('admin', 'PATCH', `/api/invoices/${v.id}`, { action: 'REFUND' });
  check('IV13', 'An unknown action is refused', r.s === 400, r.s);

  // Double billing: the same time entry on two invoices
  const day = new Date(Date.UTC(2025, 0, 1) + (Date.now() % 200) * 86400000);
  r = await call('admin', 'POST', '/api/time', { action: 'MANUAL', projectId: P, durationSeconds: 3600, startedAt: day.toISOString(), description: '[QA] billable' });
  const te = r.b.entry;
  const a1 = (await mk([{ description: '[QA] Hours', quantity: 1, unitPriceCents: 9500, timeEntryId: te.id }])).b.invoice;
  await call('admin', 'PATCH', `/api/invoices/${a1.id}`, { action: 'SEND' });
  const locked = await p.timeEntry.findUnique({ where: { id: te.id } });
  const before = await invCount();
  r = await mk([{ description: '[QA] Hours again', quantity: 1, unitPriceCents: 9500, timeEntryId: te.id }]);
  let secondSent = null;
  if (r.s === 200) secondSent = await call('admin', 'PATCH', `/api/invoices/${r.b.invoice.id}`, { action: 'SEND' });
  const teAfter = await p.timeEntry.findUnique({ where: { id: te.id } });
  check('IV14', 'Time already on a sent invoice cannot be billed on a second one', locked.isLocked && locked.invoiceId === a1.id && teAfter.invoiceId === a1.id && (r.s === 400 ? (await invCount()) === before : secondSent?.s === 400), { create: r.s, send: secondSent?.s, entryInvoice: teAfter.invoiceId === a1.id ? 'first' : teAfter.invoiceId });

  // Two drafts with the same time entry, sent one after the other
  r = await call('admin', 'POST', '/api/time', { action: 'MANUAL', projectId: P, durationSeconds: 1800, startedAt: new Date(day.getTime() + 4 * 3600000).toISOString(), description: '[QA] billable 2' });
  const te2 = r.b.entry;
  const d1 = (await mk([{ description: '[QA] d1', quantity: 1, unitPriceCents: 100, timeEntryId: te2.id }])).b.invoice;
  const d2 = (await mk([{ description: '[QA] d2', quantity: 1, unitPriceCents: 100, timeEntryId: te2.id }])).b.invoice;
  const s1 = await call('admin', 'PATCH', `/api/invoices/${d1.id}`, { action: 'SEND' });
  const s2 = await call('admin', 'PATCH', `/api/invoices/${d2.id}`, { action: 'SEND' });
  const te2After = await p.timeEntry.findUnique({ where: { id: te2.id } });
  check('IV14b', 'Of two drafts holding the same time, only the first can be sent', s1.s === 200 && s2.s === 400 && te2After.invoiceId === d1.id, { s1: s1.s, s2: s2.s });
  r = await call('beta', 'POST', '/api/invoices', { clientId: C, items: [{ description: 'x', quantity: 1, unitPriceCents: 1 }] });
  check('IV15', "Another company cannot invoice this company's client", r.s === 404 || r.s === 403, r.s);

  // ---------------- Reports and mail log per company
  const from = '2020-01-01', to = new Date().toISOString().slice(0, 10);
  r = await call('admin', 'POST', '/api/mail/generate-report', { startDate: from, endDate: to });
  const alphaIds = new Set((await p.user.findMany({ where: { accountId: ALPHA }, select: { id: true } })).map((u) => u.id));
  const betaEmails = (await p.user.findMany({ where: { accountId: BETA }, select: { email: true } })).map((u) => u.email);
  const s = new Date(from); s.setHours(0, 0, 0, 0); const e = new Date(to); e.setHours(23, 59, 59, 999);
  const dbSum = (await p.timeEntry.aggregate({ where: { accountId: ALPHA, isRunning: false, startedAt: { gte: s, lte: e } }, _sum: { durationSeconds: true } }))._sum.durationSeconds || 0;
  const rep = r.b.report || {};
  check('RP1', 'Report total equals the database total for this company only', r.s === 200 && rep.totalTrackedSeconds === dbSum, { s: r.s, report: rep.totalTrackedSeconds, db: dbSum });
  check('RP2', "Report lists no other company's employees", r.s === 200 && (rep.employeeBreakdown || []).every((x) => !betaEmails.includes(x.email)) && JSON.stringify(rep).indexOf('beta_admin@test.com') === -1, (rep.employeeBreakdown || []).map((x) => x.email));
  check('RP5', 'Each employee in the report has a name and total, inside and outside hours', (rep.employeeBreakdown || []).length > 0 && rep.employeeBreakdown.every((x) => x.userId && x.name && x.totalHoursFormatted && x.regularHoursFormatted && x.outsideHoursFormatted), rep.employeeBreakdown);
  r = await call('beta', 'POST', '/api/mail/generate-report', { startDate: from, endDate: to });
  const alphaEmails = (await p.user.findMany({ where: { accountId: ALPHA }, select: { email: true } })).map((u) => u.email);
  check('RP3', "The other company's report has none of this company's people", r.s === 200 && (r.b.report?.employeeBreakdown || []).every((x) => !alphaEmails.includes(x.email)), (r.b.report?.employeeBreakdown || []).length);
  const bad = await Promise.all([
    call('admin', 'POST', '/api/mail/generate-report', { startDate: 'x', endDate: to }),
    call('admin', 'POST', '/api/mail/generate-report', { startDate: to, endDate: from }),
    call('admin', 'POST', '/api/mail/generate-report', {}),
    call('emp', 'POST', '/api/mail/generate-report', { startDate: from, endDate: to }),
  ]);
  check('RP4', 'Report refuses bad dates, reversed ranges, missing dates and employees', bad.map((x) => x.s).join() === '400,400,400,403', bad.map((x) => x.s));

  const marker = `qa-beta-only-${Date.now()}@test.local`;
  await p.emailDeliveryLog.create({ data: { accountId: BETA, type: 'QA', recipient: marker, subject: '[QA] beta log', status: 'SENT' } });
  const la = await call('admin', 'GET', '/api/mail/audit'), lb = await call('beta', 'GET', '/api/mail/audit');
  check('MA1', "Mail log shows only this company's emails", la.s === 200 && !JSON.stringify(la.b).includes(marker) && JSON.stringify(lb.b).includes(marker), { alpha: JSON.stringify(la.b).includes(marker), beta: JSON.stringify(lb.b).includes(marker) });
  await p.emailDeliveryLog.deleteMany({ where: { recipient: marker } });

  // ---------------- Manual time (Employee)
  const md = new Date(Date.UTC(2025, 6, 1) + (Date.now() % 150) * 86400000);
  const man = (body) => call('emp', 'POST', '/api/time', { action: 'MANUAL', projectId: P, ...body });
  const tm = await Promise.all([
    man({ durationSeconds: 0, startedAt: md.toISOString() }),
    man({ durationSeconds: -60, startedAt: md.toISOString() }),
    man({ durationSeconds: 90.5, startedAt: md.toISOString() }),
    man({ durationSeconds: 3600, startedAt: new Date(Date.now() + 86400000).toISOString() }),
    man({ durationSeconds: 3600, startedAt: 'yesterday-ish' }),
    man({ durationSeconds: 25 * 3600, startedAt: md.toISOString() }),
  ]);
  check('TM1', 'Manual time refuses zero, negative, fractional, future, invalid-date and over-24h entries', tm.every((x) => x.s === 400), tm.map((x) => x.s));
  r = await man({ durationSeconds: 5400, startedAt: md.toISOString(), description: '[QA] manual' });
  const me = r.b.entry && (await p.timeEntry.findUnique({ where: { id: r.b.entry.id } }));
  check('TM2', 'A valid entry is saved with matching start, end and duration', r.s === 200 && me.durationSeconds === 5400 && me.startedAt.getTime() === md.getTime() && me.stoppedAt.getTime() === md.getTime() + 5400000 && me.userId === 'user-employee-alpha' && !me.isRunning, { s: r.s });
  r = await man({ durationSeconds: 1800, startedAt: new Date(md.getTime() + 3600000).toISOString() });
  check('TM3', 'An entry overlapping your own time is refused', r.s === 400, r.s);
  r = await call('emp2', 'POST', '/api/time', { action: 'MANUAL', projectId: P, durationSeconds: 600, startedAt: new Date(md.getTime() + 3600000).toISOString() }).catch(() => ({ s: 0 }));
  check('TM4', "Another person's time at the same hour does not count as overlap", r.s === 200 || r.s === 404, r.s);
  r = await man({ projectId: 'proj-does-not-exist', durationSeconds: 600, startedAt: new Date(md.getTime() - 86400000).toISOString() });
  check('TM5', 'Unknown project is refused', r.s === 404 || r.s === 400, r.s);
  const betaProject = await p.project.findFirst({ where: { accountId: BETA }, select: { id: true } });
  if (betaProject) {
    r = await man({ projectId: betaProject.id, durationSeconds: 600, startedAt: new Date(md.getTime() - 2 * 86400000).toISOString() });
    check('TM6', "Time on another company's project is refused", r.s === 404 || r.s === 403, r.s);
  }
  r = await call('emp', 'GET', '/api/time');
  const list = r.b.entries || r.b.timeEntries || [];
  check('TM7', 'Employee time list holds only their own entries', r.s === 200 && list.length > 0 && list.every((x) => x.userId === 'user-employee-alpha'), { s: r.s, n: list.length, keys: Object.keys(r.b || {}) });

  // ---------------- Screenshots
  const img = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  r = await call('emp', 'POST', '/api/screenshots', { imageUrl: img, timeEntryId: me.id });
  check('SC1', 'A screenshot for a stopped entry is refused', r.s === 400, r.s);
  r = await call('emp', 'POST', '/api/time', { action: 'START', projectId: P, screenShared: true, deviceId: 'qa-gaps', description: '[QA] shots' });
  const run = r.b.timer;
  r = await call('emp', 'POST', '/api/screenshots', { imageUrl: img, timeEntryId: run?.id, metadata: { intervalIndex: 1 } });
  const shot = r.b.record;
  const shotDb = shot && (await p.screenshotRecord.findUnique({ where: { id: shot.id } }));
  check('SC2', 'Employee uploads a screenshot for their running timer; saved against them and that entry', r.s === 201 && shotDb.userId === 'user-employee-alpha' && shotDb.timeEntryId === run.id, { s: r.s, b: r.b });
  r = await call('emp', 'POST', '/api/screenshots', { imageUrl: img, timeEntryId: run?.id, metadata: { intervalIndex: 1 } });
  check('SC3', 'The same interval uploaded twice keeps one record', (await p.screenshotRecord.count({ where: { timeEntryId: run.id } })) === 1, r.s);
  r = await call('emp2', 'POST', '/api/screenshots', { imageUrl: img, timeEntryId: run?.id });
  check('SC4', "A colleague cannot add screenshots to someone else's timer", r.s === 400, r.s);
  const q = `/api/screenshots?all=true&limit=200`;
  const la2 = await call('admin', 'GET', q), le = await call('emp2', 'GET', q), lbeta = await call('beta', 'GET', q);
  const ids = (x) => (x.b.screenshots || x.b.records || []).map((y) => y.id);
  check('SC5', 'Admin sees it; a colleague and another company do not', ids(la2).includes(shot.id) && !ids(le).includes(shot.id) && !ids(lbeta).includes(shot.id), { admin: ids(la2).includes(shot.id), colleague: le.s, beta: lbeta.s });
  r = await call('emp', 'DELETE', `/api/screenshots/${shot.id}`);
  const rb = await call('beta', 'DELETE', `/api/screenshots/${shot.id}`);
  check('SC6', 'Employees and other companies cannot delete it', r.s === 403 && rb.s === 404, { emp: r.s, beta: rb.s });
  r = await call('admin', 'DELETE', `/api/screenshots/${shot.id}`);
  const after = await call('admin', 'GET', q);
  check('SC7', 'Admin deletes it and it leaves the list', r.s === 200 && !ids(after).includes(shot.id), r.s);
  await call('emp', 'POST', '/api/time', { action: 'STOP', deviceId: 'qa-gaps' });

  // ---------------- Failed-email alerts
  const failed = await p.notification.create({ data: { accountId: ALPHA, type: 'INVOICE_SENT', recipientEmail: 'qa-fail@test.local', subject: '[QA] failed', bodyHtml: 'x', status: 'FAILED', retryCount: 3 } }).catch((err) => ({ err: err.message }));
  if (failed.err) check('NT0', 'Create a failed email row for the alert tests', false, failed.err.split('\n').pop());
  else {
    const ga = await call('admin', 'GET', '/api/notifications/alerts'), gb = await call('beta', 'GET', '/api/notifications/alerts');
    check('NT1', "Failed emails show as alerts for this company only", JSON.stringify(ga.b).includes('qa-fail@test.local') && !JSON.stringify(gb.b).includes('qa-fail@test.local'), { alpha: ga.s, beta: gb.s });
    r = await call('admin', 'POST', '/api/notifications/alerts', { action: 'dismiss' });
    const g2 = await call('admin', 'GET', '/api/notifications/alerts');
    check('NT2', 'Dismiss clears the alerts and they stay cleared after reload', r.s === 200 && !JSON.stringify(g2.b).includes('qa-fail@test.local'), r.s);
    await p.notification.deleteMany({ where: { id: failed.id } });
  }

  // ---------------- Settings and office timings persistence
  const st0 = (await call('admin', 'GET', '/api/settings')).b;
  const acct0 = await p.account.findUnique({ where: { id: ALPHA } });
  r = await call('admin', 'PATCH', '/api/settings', { name: '[QA] Agency', currency: 'EUR' });
  const st1 = (await call('admin', 'GET', '/api/settings')).b;
  check('SE1', 'Agency name and currency save and come back on reload', r.s === 200 && JSON.stringify(st1).includes('[QA] Agency') && JSON.stringify(st1).includes('EUR'), r.s);
  r = await call('admin', 'PATCH', '/api/settings', { replyToEmail: 'not-an-email' });
  check('SE2', 'An invalid reply-to email is refused', r.s === 400, r.s);
  r = await call('admin', 'PATCH', '/api/settings', { name: '   ' });
  check('SE3', 'An empty agency name is refused', r.s === 400, r.s);
  await p.account.update({ where: { id: ALPHA }, data: { name: acct0.name, currency: acct0.currency, replyToEmail: acct0.replyToEmail } });

  const ot0 = (await call('admin', 'GET', '/api/office-timings')).b;
  const sched0 = ot0.schedule || ot0;
  r = await call('admin', 'PUT', '/api/office-timings', { openingTime: '08:30', closingTime: '17:30', workingDays: 'MON,TUE,WED,THU,FRI', timezone: 'Europe/London' });
  const ot1 = (await call('admin', 'GET', '/api/office-timings')).b;
  const s1x = ot1.schedule || ot1;
  check('OF1', 'Office hours, working days and timezone save and come back on reload', r.s === 200 && s1x.openingTime === '08:30' && s1x.closingTime === '17:30' && s1x.workingDays === 'MON,TUE,WED,THU,FRI' && s1x.timezone === 'Europe/London', s1x);
  const ofBad = await Promise.all([
    call('admin', 'PUT', '/api/office-timings', { openingTime: '25:99', closingTime: '17:30' }),
    call('admin', 'PUT', '/api/office-timings', { openingTime: '09:00', closingTime: '17:00', timezone: 'Mars/Olympus' }),
    call('admin', 'PUT', '/api/office-timings', { workingDays: '' }),
  ]);
  check('OF2', 'Invalid time, unknown timezone and no working days are refused', ofBad.map((x) => x.s).join() === '400,400,400', ofBad.map((x) => x.s));
  const sAfterBad = (await call('admin', 'GET', '/api/office-timings')).b;
  check('OF3', 'A refused change leaves the saved hours unchanged', (sAfterBad.schedule || sAfterBad).openingTime === '08:30' && (sAfterBad.schedule || sAfterBad).timezone === 'Europe/London', sAfterBad.schedule || sAfterBad);
  await call('admin', 'PUT', '/api/office-timings', { openingTime: sched0.openingTime, closingTime: sched0.closingTime, workingDays: sched0.workingDays, timezone: sched0.timezone, allowOutsideHours: sched0.allowOutsideHours, autoCutoffEnabled: sched0.autoCutoffEnabled, dayTimings: sched0.dayTimings });

  // ---------------- Profile and password (colleague E1, password set by setpw.js)
  r = await call('emp2', 'PATCH', '/api/auth/profile', { displayName: '[QA] Nick', phone: '+1 555 0100' });
  const prof = await p.user.findUnique({ where: { id: E1 }, select: { displayName: true, phone: true, email: true } });
  check('PR1', 'Profile changes save to the database', r.s === 200 && prof.displayName === '[QA] Nick' && prof.phone === '+1 555 0100', r.s);
  const pw = await Promise.all([
    call('emp2', 'PATCH', '/api/auth/profile', { currentPassword: 'wrong-one', newPassword: 'Qa-new-pass-2' }),
    call('emp2', 'PATCH', '/api/auth/profile', { currentPassword: 'Qa-switch-pass-1', newPassword: '123' }),
    call('emp2', 'PATCH', '/api/auth/profile', { newPassword: 'Qa-new-pass-2' }),
  ]);
  check('PR2', 'Password change refuses a wrong current password, a too-short one and a missing current one', pw.every((x) => x.s >= 400 && x.s < 500), pw.map((x) => x.s));
  check('PR2b', 'After those refusals the old password still works', (await login(prof.email, 'Qa-switch-pass-1')) === 200);
  r = await call('emp2', 'PATCH', '/api/auth/profile', { currentPassword: 'Qa-switch-pass-1', newPassword: 'Qa-new-pass-2' });
  check('PR3', 'Password change works: the new one signs in, the old one does not', r.s === 200 && (await login(prof.email, 'Qa-new-pass-2')) === 200 && (await login(prof.email, 'Qa-switch-pass-1')) === 401, r.s);
  const bcrypt = require('D:/el/frontend/node_modules/bcryptjs');
  await p.user.update({ where: { id: E1 }, data: { passwordHash: await bcrypt.hash('Qa-switch-pass-1', 10), displayName: null, phone: null } });
  await p.auditLog.deleteMany({ where: { action: 'LOGIN_FAILED', entityId: prof.email } });

  // ---------------- Injection
  r = await call('admin', 'GET', "/api/projects?search=' OR 1=1--");
  const allP = await call('admin', 'GET', '/api/projects');
  check('IJ1', 'SQL in a search box is treated as text', r.s === 200 && (r.b.projects || []).length <= (allP.b.projects || []).length, r.s);
  const evil = `[QA] Robert'); DROP TABLE clienthub.ch_clients;-- <img src=x onerror=alert(1)>`;
  r = await call('admin', 'POST', '/api/clients', { name: evil, email: `qa-evil-${Date.now()}@test.local` });
  const stored = r.b.client && (await p.client.findUnique({ where: { id: r.b.client.id } }));
  check('IJ2', 'A client name with SQL and HTML is stored exactly as typed; nothing runs', (r.s === 200 || r.s === 201) && stored?.name === evil && (await p.client.count()) > 0, r.s);
  if (stored) await call('admin', 'DELETE', `/api/clients/${stored.id}`);
  const xss = '<p>Scope</p><script>window.__x=1</script><img src=x onerror="window.__x=2"><a href="javascript:alert(1)">pay</a>';
  r = await call('admin', 'POST', '/api/proposals', { clientId: C, projectId: P, title: '[QA] XSS proposal', contentHtml: xss });
  const xp = r.b.proposal;
  if (xp) {
    await call('admin', 'PATCH', `/api/proposals/${xp.id}`, { action: 'SEND', ownerReviewed: true });
    const link = (await call('admin', 'POST', `/api/proposals/${xp.id}/link`)).b.url;
    const tok = link && link.split('/proposal/')[1];
    const pub = await raw('GET', `/api/proposal/${tok}`);
    const html = JSON.stringify(pub.b || {});
    const savedHtml = (await p.proposalVersion.findFirst({ where: { proposalId: xp.id }, orderBy: { createdAt: 'desc' } }))?.contentHtml || '';
    check('IJ4', "Scripts, event handlers and javascript: links are stripped from a proposal, saved and as the client sees it", pub.s === 200 && html.includes('Scope') && !/<script|onerror|javascript:/i.test(html) && !/<script|onerror|javascript:/i.test(savedHtml), { s: pub.s });
  } else check('IJ4', 'Create a proposal for the script test', false, r);
  r = await raw('GET', '/api/time', { headers: { Cookie:'ch_session=eyJhbGciOiJub25lIn0.eyJ1c2VySWQiOiJ1c2VyLWFkbWluLWFscGhhIiwicm9sZSI6IkFETUlOIn0.' } });
  check('IJ3', 'An unsigned ("alg: none") token is refused', r.s === 401, r.s);

  await done(__dirname + '/../results/gaps.results.json');
})().catch(async (e) => { console.log('CRASH', e); await done(__dirname + '/../results/gaps.results.json'); });
