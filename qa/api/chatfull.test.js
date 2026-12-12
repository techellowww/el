// Chat for both roles: live two-way messages, typing, edit/delete rules, HTTP fallback, unread, project access.
if (!/el_app_qa/.test(process.env.DATABASE_URL || "")) { console.error("refusing: not the QA database"); process.exit(1); }
const { io } = require('D:/el/frontend/node_modules/socket.io-client');
const { call, p, check, done } = require('./lib');
const { T } = require('./api.js');
const CHAT = 'http://localhost:5101';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const connect = async (who) => {
  const tok = (await call(who, 'GET', '/api/chat/socket-token')).b.token;
  const s = io(CHAT, { auth: { token: tok }, transports: ['websocket'], reconnection: false });
  s.events = []; s.onAny((ev, data) => s.events.push([ev, data]));
  await new Promise((res, rej) => { s.on('connect', res); s.on('connect_error', rej); setTimeout(() => rej(new Error('connect timeout')), 8000); });
  return s;
};
const got = (s, ev, pred) => s.events.some(([e, d]) => e === ev && (!pred || pred(d)));
const ackEmit = (s, ev, data) => new Promise((res) => { s.emit(ev, data, (r) => res(r)); setTimeout(() => res({ timeout: true }), 5000); });
(async () => {
  const general = async (who) => { const r = await call(who, 'GET', '/api/chat/conversations'); const list = r.b.conversations || r.b; return list.find((c) => c.type === 'GENERAL'); };
  const gA = await general('admin'), gE = await general('emp');
  check('K1', 'Both roles see the same team-wide (General) chat', gA && gE && gA.id === gE.id, { a: gA && gA.id, e: gE && gE.id });
  const conv = gA.id;
  const A = await connect('admin'), E = await connect('emp');
  await ackEmit(A, 'join_room', { conversationId: conv }); await ackEmit(E, 'join_room', { conversationId: conv }); await wait(500);
  const tag = 'KCHAT ' + Date.now();

  let r = await ackEmit(E, 'send_message', { conversationId: conv, content: tag + ' from employee' }); await wait(1200);
  const empMsg = A.events.find(([e, d]) => e === 'new_message' && JSON.stringify(d).includes(tag + ' from employee'));
  check('K2', 'Employee message reaches the admin live', !!empMsg, r);
  r = await ackEmit(A, 'send_message', { conversationId: conv, content: tag + ' from admin' }); await wait(1200);
  const admMsg = E.events.find(([e, d]) => e === 'new_message' && JSON.stringify(d).includes(tag + ' from admin'));
  check('K3', 'Admin message reaches the employee live', !!admMsg, r);
  const idOf = (ev) => { const d = ev && ev[1]; return d && (d.message ? d.message.id : d.id); };
  const empMsgId = idOf(empMsg), admMsgId = idOf(admMsg);

  E.emit('typing', { conversationId: conv, isTyping: true }); await wait(800);
  check('K4', 'Admin sees the employee typing', got(A, 'user_typing'));

  E.events = []; A.events = [];
  E.emit('edit_message', { messageId: empMsgId, newContent: tag + ' edited by employee' }, () => {}); await wait(1200);
  check('K5', 'Employee edits own message; admin sees the change live', got(A, 'message_updated', (d) => JSON.stringify(d).includes('edited by employee')));
  E.events = [];
  E.emit('edit_message', { messageId: admMsgId, newContent: 'hijack' }, () => {}); await wait(1000);
  const admNow = await p.message.findUnique({ where: { id: admMsgId } });
  check('K6', "Employee cannot edit the admin's message", admNow && !/hijack/.test(admNow.content) && got(E, 'error'));
  E.events = [];
  E.emit('delete_message', { messageId: admMsgId }, () => {}); await wait(1000);
  check('K7', "Employee cannot delete the admin's message", !(await p.message.findUnique({ where: { id: admMsgId } })).isDeleted && got(E, 'error'));
  A.events = [];
  E.emit('delete_message', { messageId: empMsgId }, () => {}); await wait(1200);
  check('K8', 'Employee deletes own message; admin sees it removed live', (await p.message.findUnique({ where: { id: empMsgId } })).isDeleted && got(A, 'message_deleted'));
  E.events = [];
  A.emit('delete_message', { messageId: admMsgId }, () => {}); await wait(1200);
  check('K9', 'Admin deletes own message; employee sees it removed live', (await p.message.findUnique({ where: { id: admMsgId } })).isDeleted && got(E, 'message_deleted'));

  // HTTP path (used on hosting without the live chat server, e.g. Vercel)
  r = await call('emp', 'POST', '/api/chat/messages', { conversationId: conv, content: tag + ' via http (employee)' });
  check('K10', 'Employee can send without the live connection (HTTP)', r.s === 200 || r.s === 201, { s: r.s, b: r.b });
  const httpMsgId = (r.b.message || r.b).id;
  r = await call('admin', 'GET', '/api/chat/messages?conversationId=' + conv);
  check('K11', 'Admin reads it through HTTP history', JSON.stringify(r.b).includes(tag + ' via http (employee)'));
  r = await call('admin', 'PATCH', '/api/chat/messages', { messageId: httpMsgId, content: 'admin rewrite' });
  check('K12', "Admin cannot rewrite an employee's message over HTTP", r.s >= 400, { s: r.s });
  r = await call('emp', 'PATCH', '/api/chat/messages', { messageId: httpMsgId, content: tag + ' edited via http' });
  check('K13', 'Employee edits own message over HTTP', r.s === 200, { s: r.s, b: r.b });
  r = await call('admin', 'DELETE', '/api/chat/messages?messageId=' + httpMsgId);
  check('K14', "Admin can remove an employee's message (moderation)", r.s === 200, { s: r.s });

  // unread for both roles
  await call('admin', 'POST', '/api/chat/unread', { conversationId: conv }).catch(() => {});
  A.emit('mark_read', { conversationId: conv }); await wait(600);
  const before = (await call('admin', 'GET', '/api/chat/unread')).b;
  await call('emp', 'POST', '/api/chat/messages', { conversationId: conv, content: tag + ' unread test' });
  const after = (await call('admin', 'GET', '/api/chat/unread')).b;
  const cnt = (u) => (u.counts ? u.counts[conv] : u.unreadCounts ? u.unreadCounts[conv] : undefined) || 0;
  check('K15', 'Admin unread count goes up when the employee writes', cnt(after) === cnt(before) + 1, { before: cnt(before), after: cnt(after) });
  A.emit('mark_read', { conversationId: conv }); await wait(1000);
  check('K16', 'Opening the chat clears the admin unread count', cnt((await call('admin', 'GET', '/api/chat/unread')).b) === 0);
  const eU = (await call('emp', 'GET', '/api/chat/unread')).b;
  check('K17', 'Employee own message does not count as unread for them', cnt(eU) === 0, eU);

  // project chat access for employees
  const allE = (await call('emp', 'GET', '/api/chat/conversations')).b; const listE = allE.conversations || allE;
  const allA = (await call('admin', 'GET', '/api/chat/conversations')).b; const listA = allA.conversations || allA;
  const empProjIds = new Set(listE.filter((c) => c.type === 'PROJECT').map((c) => c.id));
  const other = listA.find((c) => c.type === 'PROJECT' && !empProjIds.has(c.id));
  check('K18', 'Employee chat list has only their projects (admin sees more)', listA.filter((c) => c.type === 'PROJECT').length > empProjIds.size, { emp: empProjIds.size, admin: listA.filter((c) => c.type === 'PROJECT').length });
  if (other) {
    r = await call('emp', 'GET', '/api/chat/messages?conversationId=' + other.id);
    check('K19', "Employee cannot read another project's chat", r.s === 403 || r.s === 404, { s: r.s });
    r = await call('emp', 'POST', '/api/chat/messages', { conversationId: other.id, content: 'sneak' });
    check('K20', "Employee cannot post in another project's chat", r.s === 403 || r.s === 404, { s: r.s });
    const jr = await ackEmit(E, 'join_room', { conversationId: other.id }); await wait(400);
    check('K21', "Employee cannot join another project's chat live", !(jr && jr.success) );
  }
  A.close(); E.close();
  await p.message.deleteMany({ where: { content: { contains: tag } } }).catch(() => {});
  await done(__dirname + '/../results/chatfull.results.json');
})().catch((err) => { console.error('CRASH', err); process.exit(1); });
