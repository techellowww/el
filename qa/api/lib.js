const OLD = __dirname + '/';
const { call, T } = require(OLD + 'api.js');
const fs = require('fs');
const env = fs.readFileSync('D:/el/frontend/.env', 'utf8');
for (const l of env.split(/\r?\n/)) {
  const m = l.match(/^([A-Z_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '');
}
const { PrismaClient } = require('D:/el/frontend/src/generated/prisma-client');
const p = new PrismaClient();
const results = [];
function check(id, name, ok, detail) {
  results.push({ id, name, ok: !!ok, detail: ok ? undefined : detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} [${id}] ${name}${ok ? '' : ' -> ' + String(JSON.stringify(detail ?? null)).slice(0, 1500)}`);
}
async function raw(method, path, { cookie, body, headers = {}, base = 'http://localhost:3100' } = {}) {
  const r = await fetch(base + path, {
    method,
    headers: { ...(cookie ? { Cookie: 'ch_session=' + T[cookie] } : {}), ...headers },
    body,
  });
  const buf = Buffer.from(await r.arrayBuffer());
  let json = null;
  try { json = JSON.parse(buf.toString('utf8')); } catch {}
  return { s: r.status, h: r.headers, buf, b: json };
}
function done(file) {
  const fail = results.filter((r) => !r.ok).length;
  fs.writeFileSync(file, JSON.stringify(results, null, 1));
  console.log(`\n${results.length - fail}/${results.length} passed`);
  return p.$disconnect();
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
module.exports = { call, T, p, check, raw, done, sleep };
