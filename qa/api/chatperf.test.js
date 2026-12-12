// Unread counts / conversation stats with real unread messages, on a QA client (removed at the end).
const { call, p, check, raw, done } = require('./lib');
let clientId;
(async () => {
  const me = (await raw('GET', '/api/auth/me', { cookie: 'admin' })).b.user;
  const emp = (await raw('GET', '/api/auth/me', { cookie: 'emp' })).b.user;
  const A = me.accountId;
  const c = await p.client.create({ data: { accountId: A, name: '[QA] Unread Client', email: 'qa-unread@clienthub.local' } });
  clientId = c.id;
  const proj = await p.project.create({ data: { accountId: A, clientId, name: '[QA] Unread Project' } });
  const t = (min) => new Date(Date.now() - min * 60000);
  const msg = (o) => p.message.create({ data: { accountId: A, clientId, senderType: 'CLIENT', content: 'qa', ...o } });
  // client channel: 2 before read mark, 3 after (1 from me, 1 deleted, 1 internal note) -> unread 2 (client msg + emp msg)
  await msg({ createdAt: t(60) });
  await msg({ createdAt: t(50) });
  await p.messageRead.create({ data: { accountId: A, clientId, userId: me.id, lastReadAt: t(40) } });
  await msg({ createdAt: t(30) });
  await msg({ createdAt: t(25), senderType: 'TEAM', senderUserId: emp.id });
  await msg({ createdAt: t(20), senderType: 'TEAM', senderUserId: me.id });
  await msg({ createdAt: t(15), isDeleted: true });
  await msg({ createdAt: t(10), senderType: 'TEAM', senderUserId: me.id, isInternalNote: true });
  // project channel: uses the client's read mark. 1 before, 2 after (one an internal note from emp -> counts for staff)
  await msg({ projectId: proj.id, createdAt: t(45) });
  const lastProj = await msg({ projectId: proj.id, createdAt: t(5), senderType: 'TEAM', senderUserId: emp.id, isInternalNote: true });
  await msg({ projectId: proj.id, createdAt: t(8) });

  let r = await raw('GET', '/api/chat/unread', { cookie: 'admin' });
  if (!r.b.unreadCounts) console.log('DEBUG', r.s, JSON.stringify(r.b));
  check('C1', 'Client chat unread = 2 (ignores own, deleted, internal note and already-read messages)', r.b.unreadCounts[clientId] === 2, r.b.unreadCounts[clientId]);
  check('C2', "Project chat unread = 2 (uses the client's read mark)", r.b.unreadCounts[proj.id] === 2, r.b.unreadCounts[proj.id]);
  r = await raw('GET', '/api/chat/conversations', { cookie: 'admin' });
  const cc = r.b.conversations.find((x) => x.id === clientId);
  const pc = r.b.conversations.find((x) => x.id === proj.id);
  check('C3', 'Client chat total = 5 visible messages; newest is the last client-visible one', cc.totalMessages === 5 && cc.unreadCount === 2 && cc.lastMessage?.senderId === me.id, { t: cc.totalMessages, u: cc.unreadCount, last: cc.lastMessage?.senderId });
  check('C4', 'Project chat total = 3, unread = 2, newest message correct', pc.totalMessages === 3 && pc.unreadCount === 2 && pc.lastMessage?.id === lastProj.id, { t: pc.totalMessages, u: pc.unreadCount });
  // employee is not assigned to this client -> must not see it
  r = await raw('GET', '/api/chat/unread', { cookie: 'emp' });
  check('C5', 'An unassigned employee does not get counts for this client', !(clientId in r.b.unreadCounts) && !(proj.id in r.b.unreadCounts));
  r = await raw('GET', '/api/chat/unread', { cookie: 'beta' });
  check('C6', 'Another account does not get counts for this client', !(clientId in r.b.unreadCounts));
  // reading clears it
  await raw('POST', '/api/chat/unread', { cookie: 'admin', body: JSON.stringify({ conversationId: clientId }), headers: { 'Content-Type': 'application/json' } });
  r = await raw('GET', '/api/chat/unread', { cookie: 'admin' });
  check('C7', 'Marking the chat read clears the client and project counts', r.b.unreadCounts[clientId] === 0 && r.b.unreadCounts[proj.id] === 0, [r.b.unreadCounts[clientId], r.b.unreadCounts[proj.id]]);
})()
  .catch((e) => console.error('CRASH', e))
  .finally(async () => {
    if (clientId) {
      await p.message.deleteMany({ where: { clientId } });
      await p.messageRead.deleteMany({ where: { clientId } });
      await p.project.deleteMany({ where: { clientId } });
      await p.client.delete({ where: { id: clientId } });
    }
    console.log('cleanup: QA client removed');
    await done(__dirname + '/../results/chatperf.results.json');
  });
