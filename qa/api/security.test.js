// Security / tenant isolation regression. Background jobs are NOT run with a valid secret (they would email real clients).
const { call, T, p, check, raw, done, sleep } = require('./lib');
const { io } = require('D:/el/frontend/node_modules/socket.io-client');
const crypto = require('crypto');

function connect(auth, extraHeaders) {
  return new Promise((resolve) => {
    const s = io('http://localhost:5101', { auth, extraHeaders, transports: ['websocket'], reconnection: false, timeout: 5000 });
    const t = setTimeout(() => resolve({ s, err: 'timeout' }), 6000);
    s.on('connect', () => { clearTimeout(t); resolve({ s }); });
    s.on('connect_error', (e) => { clearTimeout(t); resolve({ s, err: e.message }); });
  });
}
const emitAck = (s, ev, data) => new Promise((res) => { const t = setTimeout(() => res({ timeout: true }), 8000); s.emit(ev, data, (r) => { clearTimeout(t); res(r); }); });

(async () => {
  // --- Auth / tokens ---
  let r = await call('admin', 'GET', '/api/auth/me');
  check('S1', '/api/auth/me no longer returns the JWT', r.s === 200 && r.b.user && !('token' in r.b), Object.keys(r.b || {}));

  r = await call(null, 'POST', '/api/auth/login', { email: 'admin@clienthub.local', password: process.env.QA_ADMIN_PASSWORD || 'Qa-switch-pass-1' });
  check('S2', 'Login response does not contain the JWT', r.s === 200 && !JSON.stringify(r.b).includes('eyJ'), { s: r.s, keys: Object.keys(r.b || {}) });

  // Lockout on a QA-only address (no such user): 5 failures then 429
  const qaEmail = `qa-lockout-${Date.now()}@test.local`;
  const statuses = [];
  for (let i = 0; i < 6; i++) statuses.push((await call(null, 'POST', '/api/auth/login', { email: qaEmail, password: 'wrong' })).s);
  check('S3', 'Login is locked (429) after 5 failed attempts', statuses.slice(0, 5).every((x) => x === 401) && statuses[5] === 429, statuses);
  // Same answers for a real account (another company's admin, in the QA copy): no way to tell which emails exist
  const real = [];
  for (let i = 0; i < 6; i++) real.push((await call(null, 'POST', '/api/auth/login', { email: 'beta_admin@test.com', password: 'wrong-' + i })).s);
  check('S3b', 'A real account locks exactly like an unknown email (no account enumeration)', JSON.stringify(real) === JSON.stringify(statuses), { real, unknown: statuses });
  await p.auditLog.deleteMany({ where: { action: 'LOGIN_FAILED', entityId: 'beta_admin@test.com' } });

  // Token minted with a purpose (socket token) cannot be used as a session
  const tok = await call('admin', 'GET', '/api/chat/socket-token');
  check('S4', 'socket-token endpoint issues a short-lived token', tok.s === 200 && typeof tok.b.token === 'string' && tok.b.expiresIn <= 300, tok);
  r = await raw('GET', '/api/auth/me', { headers: { Cookie: 'ch_session=' + tok.b.token } });
  check('S5', 'A socket token is rejected as a login session', r.s === 401, r.s);
  r = await call(null, 'GET', '/api/chat/socket-token');
  check('S6', 'socket-token requires a session', r.s === 401, r.s);

  // --- Background / internal endpoints ---
  r = await call(null, 'POST', '/api/background/run');
  check('S7', 'Background run without credentials returns 401', r.s === 401, r.s);
  r = await call('emp', 'POST', '/api/background/run');
  check('S8', 'Background run as Employee returns 403', r.s === 403, r.s);
  r = await raw('POST', '/api/background/run', { headers: { 'x-internal-secret': 'wrong-secret' } });
  check('S9', 'Background run with a wrong internal secret returns 401', r.s === 401, r.s);
  r = await call(null, 'GET', '/api/mail/dispatch-check');
  check('S10', 'Mail dispatch-check requires a session or the internal secret', r.s === 401, r.s);

  // Broadcast endpoint on the chat server
  const fake = { accountId: 'account-alpha', conversationId: 'general', message: { id: 'spoof', content: 'spoofed' } };
  r = await raw('POST', '/api/internal/chat/broadcast', { base: 'http://localhost:5101', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(fake) });
  check('S11', 'Chat broadcast endpoint without the secret returns 401 (no spoofing)', r.s === 401, r.s);
  r = await raw('POST', '/api/internal/chat/broadcast', { base: 'http://localhost:5101', headers: { 'Content-Type': 'application/json', 'x-internal-secret': 'nope' }, body: JSON.stringify(fake) });
  check('S12', 'Chat broadcast endpoint with a wrong secret returns 401', r.s === 401, r.s);
  r = await raw('GET', '/health', { base: 'http://localhost:5101', headers: { Origin: 'https://evil.example' } });
  check('S13', 'Chat server CORS does not allow arbitrary origins', r.h.get('access-control-allow-origin') !== 'https://evil.example', r.h.get('access-control-allow-origin'));

  // --- Tenant isolation of settings / screenshots ---
  const alphaMail = await call('admin', 'GET', '/api/mail/settings');
  check('S14', 'Mail settings never return the SMTP password', alphaMail.s === 200 && !alphaMail.b.setting?.smtpPass && alphaMail.b.setting?.hasSmtpPass === true, { s: alphaMail.s, pass: alphaMail.b.setting?.smtpPass, has: alphaMail.b.setting?.hasSmtpPass });
  const betaMail = await call('beta', 'GET', '/api/mail/settings');
  check('S15', "Another account cannot read account-alpha's mail/SMTP settings", betaMail.s === 200 && (betaMail.b.setting === null || betaMail.b.setting?.accountId === 'account-beta'), betaMail.b.setting && { id: betaMail.b.setting.id, acc: betaMail.b.setting.accountId });

  const alphaOT = await call('admin', 'GET', '/api/office-timings');
  const betaOT = await call('beta', 'GET', '/api/office-timings');
  check('S16', 'Office timings are per account', alphaOT.s === 200 && betaOT.s === 200 && (betaOT.b.schedule === null || betaOT.b.schedule.accountId === 'account-beta') && alphaOT.b.schedule?.id !== betaOT.b.schedule?.id, { a: alphaOT.b.schedule?.id, b: betaOT.b.schedule?.id });

  const betaShots = await call('beta', 'GET', '/api/screenshots?all=true&limit=200');
  const alphaUserIds = (await p.user.findMany({ where: { accountId: 'account-alpha' }, select: { id: true } })).map((u) => u.id);
  check('S17', "Another account's admin sees none of account-alpha's screenshots", betaShots.s === 200 && betaShots.b.screenshots.every((s) => !alphaUserIds.includes(s.userId)), { s: betaShots.s, n: betaShots.b.screenshots?.length });
  const alphaShot = await p.screenshotRecord.findFirst({ where: { userId: { in: alphaUserIds } }, select: { id: true } });
  if (alphaShot) {
    r = await call('beta', 'DELETE', `/api/screenshots/${alphaShot.id}`);
    check('S18', "Another account cannot delete account-alpha's screenshot", r.s === 404, r.s);
  }

  r = await call('emp', 'GET', '/api/mail/settings');
  check('S19', 'Employee cannot open mail settings', r.s === 401 || r.s === 403, r.s);

  // Assignment validation: admin cannot assign another account's user
  const betaUser = await p.user.findFirst({ where: { accountId: 'account-beta' }, select: { id: true } });
  const before = await p.clientAssignment.findMany({ where: { clientId: 'client-apex-logistics' }, select: { userId: true } });
  r = await call('admin', 'PATCH', '/api/clients/client-apex-logistics', { assignedUserIds: [...before.map((a) => a.userId), betaUser.id] });
  const afterA = await p.clientAssignment.findMany({ where: { clientId: 'client-apex-logistics' }, select: { userId: true } });
  check('S20', "A user from another account cannot be assigned to a client", !afterA.some((a) => a.userId === betaUser.id), { s: r.s, after: afterA });

  // --- Sockets ---
  const sessionTokAdmin = T.admin;
  let c = await connect({ token: sessionTokAdmin });
  check('S21', 'Socket rejects a normal session JWT passed as auth.token', !!c.err, c.err || 'connected');
  c.s.close();
  c = await connect({ token: 'garbage' });
  check('S22', 'Socket rejects an invalid token', !!c.err, c.err || 'connected');
  c.s.close();

  const alphaTok = (await call('admin', 'GET', '/api/chat/socket-token')).b.token;
  const betaTok = (await call('beta', 'GET', '/api/chat/socket-token')).b.token;
  const empTok = (await call('emp', 'GET', '/api/chat/socket-token')).b.token;
  const A = await connect({ token: alphaTok });
  const B = await connect({ token: betaTok });
  const E = await connect({ token: empTok });
  check('S23', 'Socket accepts a socket token', !A.err && !B.err && !E.err, [A.err, B.err, E.err]);

  // presence: per account, no emails
  const presence = await new Promise((res) => {
    const s = io('http://localhost:5101', { auth: { token: alphaTok }, transports: ['websocket'], reconnection: false });
    s.on('presence_list', (d) => { res(d); s.close(); });
    setTimeout(() => { res(null); s.close(); }, 5000);
  });
  const betaIds = (await p.user.findMany({ where: { accountId: 'account-beta' }, select: { id: true } })).map((u) => u.id);
  check('S24', 'Presence list has no emails and no users from other accounts', presence && presence.onlineUsers.every((u) => !u.email && !betaIds.includes(u.id)), presence);

  // general channel isolation
  let betaGotAlpha = false;
  B.s.on('new_message', (d) => { if (String(d.message?.content).includes('[QA] alpha-general')) betaGotAlpha = true; });
  let empGotGeneral = false;
  E.s.on('new_message', (d) => { if (String(d.message?.content).includes('[QA] alpha-general')) empGotGeneral = true; });
  let betaTyping = false;
  B.s.on('user_typing', () => { betaTyping = true; });
  await emitAck(A.s, 'get_conversations');
  await emitAck(E.s, 'get_conversations');
  await emitAck(B.s, 'get_conversations');
  A.s.emit('typing', { conversationId: 'general', isTyping: true });
  const sent = await emitAck(A.s, 'send_message', { conversationId: 'general', content: '[QA] alpha-general ' + Date.now() });
  await sleep(1500);
  check('S25', "Another account does not receive account-alpha's General chat messages", sent?.success && !betaGotAlpha, { sent: sent?.success, betaGotAlpha });
  check('S26', "Another account does not see account-alpha's typing indicator", !betaTyping, betaTyping);
  check('S27', 'Same-account employee receives General chat messages live', empGotGeneral, empGotGeneral);

  // employee receives live client-channel messages (stale-closure bug was client-side; server side: room delivery)
  let empGotClient = false;
  E.s.on('new_message', (d) => { if (d.conversationId === 'client-bright-bakery') empGotClient = true; });
  const sc = await emitAck(A.s, 'send_message', { conversationId: 'client-bright-bakery', content: '[QA] to bakery ' + Date.now() });
  await sleep(1500);
  check('S28', 'Assigned employee receives client-channel messages live', sc?.success && empGotClient, { sc, empGotClient });

  // employee cannot join unassigned client
  r = await emitAck(E.s, 'join_room', { conversationId: 'client-apex-logistics' });
  check('S29', 'Employee cannot join an unassigned client chat', r && r.success === false, r);

  // ordered burst
  const tag = '[QA] burst ' + Date.now();
  await Promise.all(Array.from({ length: 10 }, (_, i) => emitAck(A.s, 'send_message', { conversationId: 'general', content: `${tag} #${i}` })));
  const stored = await p.message.findMany({ where: { content: { startsWith: tag } }, orderBy: { createdAt: 'asc' }, select: { content: true } });
  const order = stored.map((m) => +m.content.split('#')[1]);
  check('S30', 'A burst of 10 messages is stored in send order', order.length === 10 && order.every((v, i) => v === i), order);

  // history newest-N in chronological order
  const hist = await emitAck(A.s, 'join_room', { conversationId: 'general' });
  const times = (hist.messages || []).map((m) => Date.parse(m.createdAt));
  const newest = await p.message.findFirst({ where: { accountId: 'account-alpha', content: { startsWith: tag } }, orderBy: { createdAt: 'desc' } });
  check('S31', 'History returns the newest messages, in chronological order', times.length > 0 && times.every((t, i) => i === 0 || t >= times[i - 1]) && hist.messages[hist.messages.length - 1].id === newest.id, { n: times.length });

  // edit rules
  const own = hist.messages[hist.messages.length - 1];
  r = await emitAck(A.s, 'edit_message', { messageId: own.id, newContent: '   ' });
  check('S32', 'Editing a message to empty text is refused', r && r.success === false, r);
  const empMsg = await emitAck(E.s, 'send_message', { conversationId: 'general', content: '[QA] emp msg' });
  r = await emitAck(A.s, 'edit_message', { messageId: empMsg.message.id, newContent: 'admin rewrite' });
  check('S33', "Admin cannot edit someone else's message", r && r.success === false, r);
  const old = await p.message.create({ data: { accountId: 'account-alpha', clientId: (await p.client.findFirst({ where: { accountId: 'account-alpha', company: '__INTERNAL_GENERAL_TEAM__' } })).id, senderType: 'TEAM', senderUserId: 'user-admin-alpha', content: '[QA] old', isInternalNote: true, createdAt: new Date(Date.now() - 6 * 60000) } });
  r = await emitAck(A.s, 'edit_message', { messageId: old.id, newContent: 'late edit' });
  check('S34', 'Editing after 5 minutes is refused (socket)', r && r.success === false, r);
  r = await call('admin', 'PATCH', '/api/chat/messages', { messageId: old.id, newContent: 'late edit' });
  check('S35', 'Editing after 5 minutes is refused (REST)', r.s === 400, r);
  r = await emitAck(A.s, 'edit_message', { messageId: own.id, newContent: own.content + ' (edited)' });
  check('S36', 'Own message can be edited within 5 minutes', r && r.success === true, r);

  [A, B, E].forEach((x) => x.s.close());
  await done(__dirname + '/../results/security.results.json');
})().catch(async (e) => { console.error('CRASH', e); await p.$disconnect(); process.exit(1); });
