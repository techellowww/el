const { call, p, check, done } = require('./lib');
const ACC = 'account-alpha';
const EMP = 'user-employee-alpha';
const startTime = new Date();
let orig, evId;
(async () => {
  orig = (await p.account.findUnique({ where: { id: ACC }, select: { emailSettings: true } })).emailSettings;
  await p.account.update({ where: { id: ACC }, data: { emailSettings: JSON.stringify({ ...JSON.parse(orig || '{}'), MEETING_INVITE: true }) } });

  const start = new Date(Date.now() + 3 * 24 * 3600 * 1000);
  // Internal meeting: only the admin (.local) and the employee (.local) are invited — no external addresses
  let r = await call('admin', 'POST', '/api/events', { title: '[QA] Internal sync', startTime: start.toISOString(), endTime: new Date(start.getTime() + 3600000).toISOString(), selectedEmployeeIds: [EMP], locationUrl: 'https://meet.example.com/qa' });
  evId = r.b.event?.id;
  const invite = await p.notification.findFirst({ where: { type: 'MEETING_INVITE', createdAt: { gte: startTime }, recipientEmail: 'employee@clienthub.local' } });
  check('F26', 'Creating a meeting sends the invite (setting on)', r.s === 200 && !!invite, { s: r.s, invite: !!invite, b: r.s !== 200 ? r.b : undefined });

  r = await call('admin', 'PUT', `/api/events/${evId}`, { title: '[QA] Internal sync (moved)', startTime: new Date(start.getTime() + 7200000).toISOString(), endTime: new Date(start.getTime() + 10800000).toISOString() });
  const upd = await p.notification.findMany({ where: { type: 'MEETING_UPDATED', createdAt: { gte: startTime } } });
  const m = upd[0] && JSON.parse(upd[0].metadata);
  check('F28', 'Changing a meeting emails attendees an updated .ics', r.s === 200 && upd.length >= 1 && r.b.notified === upd.length && /METHOD:REQUEST/.test(m.icsContent) && /SEQUENCE:[1-9]/.test(m.icsContent) && /\(moved\)/.test(m.icsContent), { s: r.s, notified: r.b.notified, n: upd.length });

  r = await call('admin', 'DELETE', `/api/events/${evId}`);
  const canc = await p.notification.findMany({ where: { type: 'MEETING_CANCELLED', createdAt: { gte: startTime } } });
  const c = canc[0] && JSON.parse(canc[0].metadata);
  check('F30', 'Deleting an upcoming meeting emails a cancellation .ics', r.s === 200 && canc.length >= 1 && /METHOD:CANCEL/.test(c.icsContent) && /STATUS:CANCELLED/.test(c.icsContent), { s: r.s, n: canc.length });
  evId = null;
  require('fs').writeFileSync(__dirname + '/sample-update.ics', m?.icsContent || '');
})()
  .catch((e) => console.error('CRASH', e))
  .finally(async () => {
    await p.account.update({ where: { id: ACC }, data: { emailSettings: orig } });
    if (evId) await p.event.delete({ where: { id: evId } }).catch(() => {});
    const n = await p.notification.deleteMany({ where: { createdAt: { gte: startTime }, recipientEmail: { endsWith: '.local' } } });
    const restored = (await p.account.findUnique({ where: { id: ACC }, select: { emailSettings: true } })).emailSettings === orig;
    console.log('cleanup: setting restored =', restored, '; removed', n.count, '.local notifications');
    await done(__dirname + '/../results/meeting.results.json');
  });
