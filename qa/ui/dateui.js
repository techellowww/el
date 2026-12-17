// Date fields in every module: planning dates cannot be in the past, a start date cannot be after its end date,
// and history filters stop at today. Checks the limits the picker uses, typed values, and the server.
if (!/el_app_qa/.test(process.env.DATABASE_URL || "")) { console.error("refusing: not the QA database"); process.exit(1); }
const { chromium } = require("D:/el/frontend/node_modules/playwright");
const { T, call, p } = require("../api/lib.js");
const fs = require("fs");
const B = "http://localhost:3100", OUT = __dirname + "/../results/dateui/"; fs.mkdirSync(OUT, { recursive: true });
const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const at = (n, h = 10) => { const d = new Date(); d.setDate(d.getDate() + n); d.setHours(h, 0, 0, 0); return d.toISOString(); };
const TODAY = day(0), TAG = "[QA] dates";
const results = [];
const check = (id, name, ok, info) => { results.push(!!ok); console.log((ok ? "PASS" : "FAIL") + ` [${id}] ${name}` + (ok ? "" : " -> " + JSON.stringify(info))); };
const lim = (l) => l.evaluate((e) => ({ min: e.min, max: e.max, value: e.value, valid: e.validity.valid }));

(async () => {
  const b = await chromium.launch({ channel: "chrome" });
  const c = await b.newContext({ viewport: { width: 1366, height: 900 } });
  await c.addCookies([{ name: "ch_session", value: T.admin, url: B }]);
  const pg = await c.newPage(); const errs = []; pg.on("pageerror", (e) => errs.push(e.message));
  const clean = async () => { await p.event.deleteMany({ where: { title: { startsWith: TAG } } }); };
  await clean();

  // Calendar: new meeting
  await pg.goto(B + "/calendar"); await pg.getByRole("button", { name: /New Meeting|Schedule/ }).first().click();
  const s = pg.getByTestId("event-start-date"), e = pg.getByTestId("event-end-date"); await s.waitFor();
  let a = await lim(s); check("DT1", "New meeting: start date cannot be before today", a.min === TODAY, a);
  await s.fill(day(5)); a = await lim(e); check("DT2", "New meeting: end date follows the start and cannot be before it", a.value === day(5) && a.min === day(5), a);
  a = await lim(s); check("DT3", "New meeting: start can still move later until an end date is picked", a.max === "" && a.valid, a);
  await e.fill(day(7)); a = await lim(s); check("DT4", "New meeting: once an end date is picked, later start dates are disabled", a.max === day(7), a);
  await s.fill(day(8)); a = await lim(s); check("DT5", "New meeting: a typed start after the end is invalid", !a.valid, a);
  await s.fill(day(-1)); a = await lim(s); check("DT6", "New meeting: a typed past date is invalid", !a.valid, a);
  await pg.locator("form input[type=text]").first().fill(TAG + " past");
  await pg.locator("form button[type=submit]").last().click(); await pg.waitForTimeout(1200);
  check("DT7", "New meeting: the form does not save a past date", (await p.event.count({ where: { title: TAG + " past" } })) === 0);
  await pg.screenshot({ path: OUT + "calendar.png" });

  // Calendar: server
  let r = await call("admin", "POST", "/api/events", { title: TAG + " y", startTime: at(-1), endTime: at(-1, 11) });
  check("DT8", "Server refuses a meeting on a past date", r.s === 400 && /past date/.test(r.b.error || ""), r);
  r = await call("admin", "POST", "/api/events", { title: TAG + " today", startTime: new Date(Date.now() + 60000).toISOString(), endTime: new Date(Date.now() + 7200000).toISOString() });
  check("DT9", "Server accepts a meeting today", r.s === 200, r);
  r = await call("admin", "POST", "/api/events", { title: TAG + " future", startTime: at(3), endTime: at(4) });
  const fut = r.b.event?.id;
  r = await call("admin", "PUT", `/api/events/${fut}`, { startTime: at(-2), endTime: at(4) });
  check("DT10", "Server refuses moving a meeting to a past date", r.s === 400 && /past date/.test(r.b.error || ""), r);
  await p.event.update({ where: { id: fut }, data: { startTime: new Date(at(-3)), endTime: new Date(at(2)) } });

  // Calendar: edit a meeting that started in the past and is still going
  await pg.goto(B + "/calendar"); await pg.waitForTimeout(2500);
  const card = pg.locator("div", { hasText: TAG + " future" }).filter({ has: pg.getByTitle(/Edit event/) }).last();
  await card.getByTitle(/Edit event/).click();
  const dlg = pg.getByRole("dialog").last(), es = dlg.locator("input[type=date]").nth(0), ee = dlg.locator("input[type=date]").nth(1);
  a = await lim(es); check("DT11", "Edit meeting: start limited by the end date; its saved past date stays valid", a.valid && a.max === day(2) && a.value === day(-3), a);
  await dlg.locator("input").first().fill(TAG + " future v2"); await dlg.locator("button[type=submit]").click(); await pg.waitForTimeout(2000);
  check("DT12", "Edit meeting: other details of a past meeting can still be changed", (await p.event.findUnique({ where: { id: fut } })).title === TAG + " future v2");
  const card2 = pg.locator("div", { hasText: TAG + " future v2" }).filter({ has: pg.getByTitle(/Edit event/) }).last();
  await card2.getByTitle(/Edit event/).click();
  await es.fill(day(-1)); a = await lim(es); check("DT13", "Edit meeting: moving to another past date is invalid", !a.valid && a.min === TODAY, a);
  await es.fill(day(1)); a = await lim(ee); check("DT14", "Edit meeting: end cannot be before the start", a.min === day(1), a);

  // Invoices
  await pg.goto(B + "/invoices"); await pg.waitForTimeout(2000);
  await pg.getByRole("button", { name: /New Invoice|Create Invoice/ }).first().click();
  const due = pg.getByTestId("invoice-due-date"); await due.waitFor();
  a = await lim(due); check("DT15", "Invoice: due date cannot be before today", a.min === TODAY, a);
  await due.fill(day(-1)); check("DT16", "Invoice: a typed past due date is invalid", !(await lim(due)).valid);
  const items = [{ description: TAG, quantity: 1, unitPriceCents: 1000 }], clientId = "client-bright-bakery";
  r = await call("admin", "POST", "/api/invoices", { clientId, items, dueDate: day(-1) });
  check("DT17", "Server refuses a past due date", r.s === 400 && /past/.test(r.b.error || ""), r);
  for (const [n, d] of [["today", TODAY], ["next week", day(7)], ["none", undefined]]) {
    r = await call("admin", "POST", "/api/invoices", { clientId, items, dueDate: d }); check("DT18 " + n, `Server accepts due date: ${n}`, r.s === 200, r);
    if (r.b.invoice) await p.invoice.delete({ where: { id: r.b.invoice.id } });
  }

  // History filters: past allowed, future not, and From / To limit each other
  for (const [id, path, f, t] of [["Time Sheet", "/time-sheet", "timesheet-from-date", "timesheet-to-date"], ["Screenshots", "/screenshot", "filter-from-date", "filter-to-date"], ["Mail report", "/mail", "manual-report-from-date", "manual-report-to-date"]]) {
    await pg.goto(B + path); const F = pg.getByTestId(f), To = pg.getByTestId(t); await F.waitFor({ timeout: 15000 }); await pg.waitForTimeout(800);
    a = await lim(To); check("DT19 " + id, `${id}: To date stops at today`, a.max === TODAY && a.value === TODAY, a);
    await F.fill(day(-10)); await To.fill(day(-4)); const x = await lim(F), y = await lim(To);
    check("DT20 " + id, `${id}: past dates work, dates after To are disabled in From`, x.value === day(-10) && x.max === day(-4) && y.min === day(-10) && x.valid && y.valid, { x, y });
    await F.fill(day(-2)); a = await lim(F);
    check("DT21 " + id, `${id}: a typed From after To is not accepted`, a.value === day(-4) || !a.valid, a);
    await pg.screenshot({ path: OUT + path.slice(1) + ".png" });
  }
  await pg.goto(B + "/time-sheet"); await pg.waitForTimeout(1500);
  const tf = pg.getByTestId("timesheet-from-date"); await tf.focus();
  const y0 = `${new Date().getFullYear() - 1}-06-06`; /* same day and month, so the browser language does not matter */ await tf.pressSequentially(`${y0.slice(5, 7)}${y0.slice(8)}${y0.slice(0, 4)}`, { delay: 60 });
  a = await lim(tf); check("DT22", "Time Sheet: typing a date by keyboard is not interrupted", a.value === y0, { a, want: y0 });

  check("DT23", "No page errors", errs.length === 0, errs);
  await clean(); await b.close();
  console.log(`DATES ${results.filter(Boolean).length}/${results.length} passed`); await p.$disconnect();
})().catch(async (e) => { console.log("CRASH", e.message); process.exit(1); });
