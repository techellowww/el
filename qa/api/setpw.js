// Sets known test passwords in the QA copy only, and records which users have them.
const { p } = require('./lib.js');
const bcrypt = require('D:/el/frontend/node_modules/bcryptjs');
(async () => {
  const d = (await p.$queryRawUnsafe('select current_database() d'))[0].d;
  if (d !== 'el_app_qa') throw new Error('WRONG DB ' + d);
  const ids = ['user-admin-alpha', 'user-employee-alpha', 'fda34816-3a0c-488a-acac-3a7f91401d80'];
  const hash = await bcrypt.hash('Qa-switch-pass-1', 10);
  await p.user.updateMany({ where: { id: { in: ids } }, data: { passwordHash: hash } });
  const users = await p.user.findMany({ where: { id: { in: ids } }, select: { id: true, email: true, role: true, isActive: true } });
  require('fs').writeFileSync(__dirname + '/../results/qa_users.json', JSON.stringify(users));
  console.log('passwords set for', users.length, 'users'); await p.$disconnect();
})().catch((e) => { console.error(e.message); process.exit(1); });
