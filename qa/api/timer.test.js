// Timer & screen-share server flows. QA rows are marked "[QA]" and removed at the end.
const { call, p, check, raw, done, sleep } = require('./lib');
const EMP = 'user-employee-alpha';
const PROJ = 'proj-bakery-redesign';
const OTHER_PROJ = 'proj-apex-fleet'; // client not assigned to the employee
const QA = '[QA] timer test';

async function running() {
  return p.timeEntry.findMany({ where: { userId: EMP, isRunning: true } });
}

(async () => {
  await call('emp', 'POST', '/api/time', { action: 'STOP', deviceId: 'qa-device-1' });
  await p.timeEntry.updateMany({ where: { userId: EMP, isRunning: true }, data: { isRunning: false, stoppedAt: new Date() } });

  // GET state
  let r = await call('emp', 'GET', '/api/time');
  check('T1', 'GET /api/time returns server state', r.s === 200 && 'activeTimer' in r.b && r.b.heartbeatIntervalMs === 30000 && r.b.serverNow, r);

  // Start without share -> nothing created
  const before = await p.timeEntry.count({ where: { userId: EMP } });
  r = await call('emp', 'POST', '/api/time', { action: 'START', projectId: PROJ, description: QA });
  const after = await p.timeEntry.count({ where: { userId: EMP } });
  check('T2', 'START without screenShared is refused and creates no record', r.s === 400 && before === after, { r, before, after });

  r = await call('emp', 'POST', '/api/time', { action: 'START', projectId: PROJ, description: QA, screenShared: false });
  check('T3', 'START with declined/cancelled share (screenShared:false) is refused', r.s === 400, r);

  // Start on unassigned client's project
  r = await call('emp', 'POST', '/api/time', { action: 'START', projectId: OTHER_PROJ, description: QA, screenShared: true });
  check('T4', 'START on an unassigned client project returns 404', r.s === 404, r);

  // Concurrent starts -> exactly one running timer
  const starts = await Promise.all(
    Array.from({ length: 6 }, () => call('emp', 'POST', '/api/time', { action: 'START', projectId: PROJ, description: QA, screenShared: true, deviceId: 'qa-device-1' }))
  );
  const run = await running();
  check('T5', '6 parallel STARTs create exactly one running timer', run.length === 1 && starts.filter((x) => x.s === 200).length === 1, { statuses: starts.map((x) => x.s), running: run.length });
  const timerId = run[0]?.id;

  // Heartbeat
  await p.timeEntry.update({ where: { id: timerId }, data: { lastActivityAt: new Date(Date.now() - 60000) } });
  r = await call('emp', 'POST', '/api/time', { action: 'HEARTBEAT', streamActive: true, deviceId: 'qa-device-1' });
  let row = await p.timeEntry.findUnique({ where: { id: timerId } });
  check('T6', 'HEARTBEAT with an active share refreshes lastActivityAt', r.s === 200 && Date.now() - row.lastActivityAt.getTime() < 5000, { r, last: row.lastActivityAt });

  await p.timeEntry.update({ where: { id: timerId }, data: { lastActivityAt: new Date(Date.now() - 60000) } });
  r = await call('emp', 'POST', '/api/time', { action: 'HEARTBEAT', streamActive: false });
  row = await p.timeEntry.findUnique({ where: { id: timerId } });
  check('T7', 'HEARTBEAT without a share does not keep an unpaused timer alive', Date.now() - row.lastActivityAt.getTime() > 50000, { r, last: row.lastActivityAt });

  // Pause via a beacon-style body (text/plain), like the pagehide handler sends
  await sleep(2000);
  const pauseSentAt = Date.now();
  r = await raw('POST', '/api/time', {
    cookie: 'emp',
    headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
    body: JSON.stringify({ action: 'PAUSE', reason: 'PAGE_UNLOAD', at: new Date().toISOString(), deviceId: 'qa-device-1' }),
  });
  row = await p.timeEntry.findUnique({ where: { id: timerId } });
  check('T8', 'PAUSE sent as a sendBeacon body (text/plain) pauses the timer', r.s === 200 && row.pausedAt && row.isRunning, { s: r.s, b: r.b, pausedAt: row.pausedAt });

  // Paused timer does not count
  r = await call('emp', 'GET', '/api/time');
  const a1 = r.b.activeTimer?.activeSeconds;
  await sleep(2500);
  r = await call('emp', 'GET', '/api/time');
  const a2 = r.b.activeTimer?.activeSeconds;
  check('T9', 'Paused timer does not accumulate time', a1 !== undefined && a1 === a2, { a1, a2 });

  // A paused timer is kept alive only by tabs on the device that started it
  await p.timeEntry.update({ where: { id: timerId }, data: { lastActivityAt: new Date(Date.now() - 60000) } });
  r = await call('emp', 'POST', '/api/time', { action: 'HEARTBEAT', streamActive: false, deviceId: 'qa-device-2' });
  row = await p.timeEntry.findUnique({ where: { id: timerId } });
  check('T10a', 'HEARTBEAT from another device does not keep a paused timer alive', Date.now() - row.lastActivityAt.getTime() > 50000, { last: row.lastActivityAt });
  r = await call('emp', 'POST', '/api/time', { action: 'HEARTBEAT', streamActive: false, deviceId: 'qa-device-1' });
  row = await p.timeEntry.findUnique({ where: { id: timerId } });
  check('T10', 'HEARTBEAT from its own device keeps a paused timer alive (tab open, waiting for re-share)', Date.now() - row.lastActivityAt.getTime() < 5000, { last: row.lastActivityAt });

  r = await call('emp', 'POST', '/api/time', { action: 'RESUME', screenShared: true, deviceId: 'qa-device-2' });
  row = await p.timeEntry.findUnique({ where: { id: timerId } });
  check('T10b', 'RESUME from another device is refused and does not take the timer over', r.s === 403 && r.b.otherDevice && row.pausedAt && row.deviceId === 'qa-device-1', { s: r.s, pausedAt: row.pausedAt, deviceId: row.deviceId });

  // Resume rules
  r = await call('emp', 'POST', '/api/time', { action: 'RESUME' });
  row = await p.timeEntry.findUnique({ where: { id: timerId } });
  check('T11', 'RESUME without a successful re-share is refused; timer stays paused', r.s === 400 && row.pausedAt, { r, pausedAt: row.pausedAt });

  r = await call('emp', 'POST', '/api/time', { action: 'RESUME', screenShared: true, deviceId: 'qa-device-1' });
  row = await p.timeEntry.findUnique({ where: { id: timerId } });
  const pausedFor = Math.floor((Date.now() - pauseSentAt) / 1000);
  check('T12', 'RESUME after re-share continues the timer and adds the paused time', r.s === 200 && !row.pausedAt && row.pausedSeconds >= 2 && Math.abs(row.pausedSeconds - pausedFor) <= 1, { s: r.s, pausedSeconds: row.pausedSeconds, pausedFor });

  // Only the device that started the timer can stop or pause it
  r = await call('emp', 'POST', '/api/time', { action: 'STOP', deviceId: 'qa-device-2' });
  row = await p.timeEntry.findUnique({ where: { id: timerId } });
  check('T12a', 'STOP from another device is refused (403) and the timer keeps running', r.s === 403 && r.b.otherDevice && /another device/i.test(r.b.error || '') && row.isRunning && !row.pausedAt, { s: r.s, b: r.b, running: row.isRunning });
  r = await call('emp', 'POST', '/api/time', { action: 'STOP' });
  row = await p.timeEntry.findUnique({ where: { id: timerId } });
  check('T12b', 'STOP with no device is refused for a timer that has one', r.s === 403 && row.isRunning, { s: r.s });
  r = await call('emp', 'POST', '/api/time', { action: 'STOP', deviceId: 'qa-device-2', description: '[Auto-stopped: 15 minutes of inactivity]' });
  row = await p.timeEntry.findUnique({ where: { id: timerId } });
  check('T12c', 'Inactivity auto-stop from another device is refused', r.s === 403 && row.isRunning, { s: r.s });
  r = await call('emp', 'POST', '/api/time', { action: 'PAUSE', reason: 'QA', deviceId: 'qa-device-2' });
  row = await p.timeEntry.findUnique({ where: { id: timerId } });
  check('T12d', 'PAUSE from another device is refused and the timer keeps counting', r.s === 403 && !row.pausedAt, { s: r.s, pausedAt: row.pausedAt });

  // Stop: duration excludes paused time
  await sleep(1500);
  r = await call('emp', 'POST', '/api/time', { action: 'STOP', deviceId: 'qa-device-1' });
  row = await p.timeEntry.findUnique({ where: { id: timerId } });
  const wall = Math.round((row.stoppedAt - row.startedAt) / 1000);
  check('T13', 'STOP finalizes with paused time excluded', r.s === 200 && !row.isRunning && row.durationSeconds === wall - row.pausedSeconds, { duration: row.durationSeconds, wall, paused: row.pausedSeconds });

  r = await call('emp', 'POST', '/api/time', { action: 'STOP' });
  check('T14', 'A second STOP reports alreadyStopped and changes nothing', (r.s === 200 && (r.b.alreadyStopped || r.b.entry === null)) || r.s === 404, r);

  r = await call('emp', 'POST', '/api/time', { action: 'RESUME', screenShared: true });
  check('T15', 'RESUME with no timer returns 409', r.s === 409, r);

  // Stale heartbeat -> finalized at last activity (tab closed / crash)
  r = await call('emp', 'POST', '/api/time', { action: 'START', projectId: PROJ, description: QA, screenShared: true });
  const staleId = r.b?.timer?.id;
  const lastSeen = new Date(Date.now() - 4 * 60 * 1000);
  await p.timeEntry.update({ where: { id: staleId }, data: { startedAt: new Date(Date.now() - 10 * 60 * 1000), lastActivityAt: lastSeen } });
  r = await call('emp', 'GET', '/api/time');
  row = await p.timeEntry.findUnique({ where: { id: staleId } });
  check('T16', 'Timer with heartbeat stale >3 min is finalized at the last heartbeat', !r.b.activeTimer && !row.isRunning && Math.abs(row.stoppedAt - lastSeen) < 1000 && row.durationSeconds === 360, { active: r.b.activeTimer, stoppedAt: row.stoppedAt, dur: row.durationSeconds });

  // One missed heartbeat (90 s) is tolerated
  r = await call('emp', 'POST', '/api/time', { action: 'START', projectId: PROJ, description: QA, screenShared: true });
  const liveId = r.b?.timer?.id;
  await p.timeEntry.update({ where: { id: liveId }, data: { lastActivityAt: new Date(Date.now() - 90 * 1000) } });
  r = await call('emp', 'GET', '/api/time');
  check('T17', 'A missed heartbeat (90 s gap) does not stop the timer', r.b.activeTimer?.id === liveId, r.b.activeTimer);

  // Paused timer that went stale ends at its pause time
  await call('emp', 'POST', '/api/time', { action: 'PAUSE', reason: 'QA' });
  const pausedAtRow = await p.timeEntry.findUnique({ where: { id: liveId } });
  await p.timeEntry.update({ where: { id: liveId }, data: { lastActivityAt: new Date(Date.now() - 5 * 60 * 1000) } });
  r = await call('emp', 'GET', '/api/time');
  row = await p.timeEntry.findUnique({ where: { id: liveId } });
  check('T18', 'A stale paused timer is finalized at its pause time', !row.isRunning && Math.abs(row.stoppedAt - pausedAtRow.pausedAt) < 1000, { stoppedAt: row.stoppedAt, pausedAt: pausedAtRow.pausedAt });

  // Manual time validation
  const tomorrow = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
  r = await call('emp', 'POST', '/api/time', { action: 'MANUAL', projectId: PROJ, description: QA, startedAt: tomorrow, durationSeconds: 3600 });
  check('T19', 'MANUAL entry in the future (incl. year 2030) is refused', r.s === 400, r);
  r = await call('emp', 'POST', '/api/time', { action: 'MANUAL', projectId: PROJ, description: QA, startedAt: '2030-01-01T10:00:00Z', durationSeconds: 3600 });
  check('T19b', 'MANUAL entry dated 2030 is refused', r.s === 400, r);
  r = await call('emp', 'POST', '/api/time', { action: 'MANUAL', projectId: PROJ, description: QA, durationSeconds: 12.5 });
  check('T20', 'MANUAL with a non-integer duration is refused', r.s === 400, r);
  r = await call('emp', 'POST', '/api/time', { action: 'MANUAL', projectId: PROJ, description: QA, durationSeconds: 25 * 3600 });
  check('T21', 'MANUAL over 24 h is refused', r.s === 400, r);
  const okStart = new Date(Date.now() - 3 * 24 * 3600 * 1000);
  okStart.setUTCHours(3, 0, 0, 0);
  r = await call('emp', 'POST', '/api/time', { action: 'MANUAL', projectId: PROJ, description: QA, startedAt: okStart.toISOString(), durationSeconds: 1800 });
  check('T22', 'A valid past MANUAL entry is saved', r.s === 200 && r.b.entry?.durationSeconds === 1800, r);
  r = await call('emp', 'POST', '/api/time', { action: 'MANUAL', projectId: PROJ, description: QA, startedAt: new Date(okStart.getTime() + 600000).toISOString(), durationSeconds: 600 });
  check('T23', 'An overlapping MANUAL entry is refused', r.s === 400, r);

  // Cleanup QA rows
  const del = await p.timeEntry.deleteMany({ where: { userId: EMP, description: { contains: '[QA]' } } });
  console.log('cleanup: removed', del.count, 'QA time entries');
  await done(__dirname + '/../results/timer.results.json');
})().catch(async (e) => {
  console.error('CRASH', e);
  await p.timeEntry.deleteMany({ where: { userId: EMP, description: { contains: '[QA]' } } });
  await p.$disconnect();
});
