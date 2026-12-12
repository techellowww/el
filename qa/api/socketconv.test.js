// Socket get_conversations must match GET /api/chat/conversations, with real unread data (QA client removed at the end).
const { p, check, raw, done } = require('./lib');
const { io } = require('D:/el/frontend/node_modules/socket.io-client');
let clientId;
const viaSocket = (who) => new Promise(async (resolve, reject) => {
  const tok = (await raw('GET', '/api/chat/socket-token', { cookie: who })).b.token;
  const s = io('http://localhost:5101', { auth: { token: tok }, transports: ['websocket'], extraHeaders: { Origin: 'http://localhost:3100' } });
  const timer = setTimeout(() => { s.close(); reject(new Error('timeout')); }, 8000);
  s.on('connect', () => s.emit('get_conversations', (data) => { clearTimeout(timer); s.close(); resolve(data); }));
  s.on('conversations_list', (data) => { clearTimeout(timer); s.close(); resolve(data); });
  s.on('connect_error', (e) => { clearTimeout(timer); reject(e); });
});
const norm = (list) => JSON.stringify((list || []).map((c) => ({ id: c.id, t: c.totalMessages, u: c.unreadCount, last: c.lastMessage?.id || null, sender: c.lastMessage?.sender?.name || null })));
(async () => {
  const me = (await raw('GET', '/api/auth/me', { cookie: 'admin' })).b.user;
  const A = me.accountId;
  const c = await p.client.create({ data: { accountId: A, name: '[QA] Socket Client' , email: 'qa-sock@clienthub.local' } }); // no company on purpose
  clientId = c.id;
  const proj = await p.project.create({ data: { accountId: A, clientId, name: '[QA] Socket Project' } });
  for (let i = 0; i < 3; i++) await p.message.create({ data: { accountId: A, clientId, senderType: 'CLIENT', content: 'qa' + i, createdAt: new Date(Date.now() - (10 - i) * 60000) } });
  await p.message.create({ data: { accountId: A, clientId, projectId: proj.id, senderType: 'CLIENT', content: 'qa-p' } });
  for (const who of ['admin', 'emp']) {
    const http = (await raw('GET', '/api/chat/conversations', { cookie: who })).b.conversations;
    const sock = await viaSocket(who);
    const list = sock.conversations || sock;
    check('S-' + who, `Socket and HTTP conversation lists match for ${who} (ids, totals, unread, newest message)`, norm(http) === norm(list), { http: norm(http).slice(0, 200), sock: norm(list).slice(0, 200) });
    if (who === 'admin') {
      const qa = list.find((x) => x.id === clientId);
      check('S-nocompany', 'A client with no company now appears in chat with its unread count', qa && qa.unreadCount === 3 && list.some((x) => x.id === proj.id && x.unreadCount === 1), qa);
    }
  }
})()
  .catch((e) => console.error('CRASH', e.message))
  .finally(async () => {
    if (clientId) {
      await p.message.deleteMany({ where: { clientId } });
      await p.project.deleteMany({ where: { clientId } });
      await p.client.delete({ where: { id: clientId } });
    }
    console.log('cleanup: QA client removed');
    await done(__dirname + '/../results/socketconv.results.json');
    process.exit(0);
  });
