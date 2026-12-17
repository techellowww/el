// Calendar times: the end follows the start, earlier end times cannot be chosen, and meetings are really created and edited.
if (!/el_app_qa/.test(process.env.DATABASE_URL || "")) { console.error("refusing: not the QA database"); process.exit(1); }
const pw = require("D:/el/frontend/node_modules/playwright");
const { T, p } = require("../api/lib.js");
const fs = require("fs");
const FF = process.env.QA_BROWSER === "firefox"; // the installed Firefox, with a temporary profile
const B = "http://localhost:3100", TAG = "[QA] caltime", OUT = __dirname + "/../results/caltime/";
fs.mkdirSync(OUT, { recursive: true });
const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const local = (d) => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")} ${String(x.getHours()).padStart(2, "0")}:${String(x.getMinutes()).padStart(2, "0")}`; };
const results = [];
(async () => {
  const b = await (FF ? pw.firefox.launch({ channel: "moz-firefox" }) : pw.chromium.launch({ channel: "chrome" }));
  for (const who of ["admin", "emp"]) {
    const c = await b.newContext({ viewport: { width: 1366, height: 900 } });
    await c.addCookies([{ name: "ch_session", value: T[who], url: B }]);
    const pg = await c.newPage(); pg.setDefaultTimeout(8000);
    const errs = []; pg.on("pageerror", (e) => errs.push(e.message)); pg.on("dialog", (d) => d.accept());
    const step = async (id, name, fn) => {
      let info; try { info = await fn(); } catch (e) { info = e.message.split("\n").slice(0, 2).join(" "); }
      const ok = info === true; results.push(ok); console.log((ok ? "PASS" : "FAIL") + ` [${id} ${who}] ${name}` + (ok ? "" : " -> " + JSON.stringify(info ?? null).slice(0, 500)));
      if (!ok) await pg.screenshot({ path: OUT + id + "-" + who + ".png" }).catch(() => {});
    };
    if (who === "emp") await p.user.update({ where: { id: "user-employee-alpha" }, data: { canManageCalendar: true } });
    await p.event.deleteMany({ where: { title: { contains: TAG } } });
    await pg.goto(B + "/calendar"); await pg.waitForTimeout(3000);
    const id = (x) => pg.getByTestId(x), hour = (w) => id(`${w}-hour`), min = (w) => id(`${w}-minute`);
    const read = async (w) => { const pmOn = await id(`${w}-pm`).evaluate((e) => e.className.includes("bg-white")); return `${await hour(w).inputValue()}:${await min(w).inputValue()} ${pmOn ? "PM" : "AM"}`; };
    const set = async (w, h, m, ap) => { if (ap) await id(`${w}-${ap}`).click(); if (h) await hour(w).selectOption(h); if (m) await min(w).selectOption(m); };
    const off = (w) => hour(w).locator("option:disabled").evaluateAll((e) => e.map((x) => x.value));
    const S = "event-start-time", E = "event-end-time";
    const openNew = async (title) => {
      await pg.getByRole("button", { name: /New Meeting/ }).first().click(); await pg.waitForTimeout(500);
      const t = pg.getByPlaceholder(/Discovery Call/); await t.click(); await pg.keyboard.type(title);
      await id("event-start-date").fill(day(1)); // tomorrow, so the result does not depend on the time of the test
      if (who === "emp") await pg.locator("form select").nth(1).selectOption({ index: 1 });
    };
    const submit = async () => { await pg.locator("form button[type=submit]").last().click(); await pg.waitForTimeout(3000); };
    const ev = (t) => p.event.findFirst({ where: { title: t } });

    await openNew(TAG + " one");
    await step("CT1", "Choosing a 3:00 PM start moves the end to 4:00 PM", async () => { await set(S, "3", "00", "pm"); const e = await read(E); return e === "4:00 PM" || e; });
    await step("CT2", "End times before the start are disabled (AM, 12, 1 and 2 PM)", async () => { const am = await id(E + "-am").isDisabled(), o = await off(E); return (am && o.join() === "1,2,12") || { am, o }; });
    await step("CT3", "A later end time can be chosen and stays", async () => { await set(E, "5", "45"); await set(S, "3", "30"); const e = await read(E); return e === "5:45 PM" || e; });
    await step("CT4", "Ending in the start's own hour gives a time after the start", async () => { await hour(E).selectOption("3"); const e = await read(E), o = await min(E).locator("option:disabled").count(); await min(E).selectOption("50"); return (e === "3:45 PM" && o === 31 && (await read(E)) === "3:50 PM") || { e, o }; });
    await step("CT5", "The meeting is created with exactly these times", async () => { await pg.screenshot({ path: OUT + "form-" + who + ".png" }); await submit(); const x = await ev(TAG + " one"); return (x && local(x.startTime) === day(1) + " 15:30" && local(x.endTime) === day(1) + " 15:50" && (await pg.locator("main").innerText()).includes(TAG + " one")) || { x, t: await pg.locator("form").innerText().catch(() => "closed") }; });
    await openNew(TAG + " late");
    await step("CT6", "A start after 11 PM ends the next day, and going back returns to the same day", async () => { await set(S, "11", "30", "pm"); const a = [await read(E), await id("event-end-date").inputValue()]; await set(S, "9", "00", "am"); const z = [await read(E), await id("event-end-date").inputValue()]; return (a.join() === `12:30 AM,${day(2)}` && z.join() === `10:00 AM,${day(1)}`) || { a, z }; });
    await step("CT7", "With an end on a later day, every time is allowed; back on the same day it is corrected", async () => { await set(S, "2", "00", "pm"); await id("event-end-date").fill(day(2)); const o = await off(E); await set(E, "9", "15", "am"); const a = await read(E); await id("event-end-date").fill(day(1)); const z = await read(E); await id("event-end-date").fill(day(2)); await set(E, "9", "15", "am"); return (o.length === 0 && a === "9:15 AM" && z === "3:00 PM") || { o, a, z }; });
    await step("CT8", "A meeting over several days is created", async () => { await submit(); const x = await ev(TAG + " late"); return (x && local(x.startTime) === day(1) + " 14:00" && local(x.endTime) === day(2) + " 09:15" && (await pg.locator("div.rounded-2xl", { has: pg.locator("h3, h4", { hasText: TAG + " late" }) }).last().innerText()).match(/•/g).length === 2) || x; });
    await openNew(TAG + " x");
    await step("CT9", "The next new meeting starts again with a one hour meeting that has not passed", async () => { await pg.getByRole("button", { name: "Cancel" }).last().click(); await pg.getByRole("button", { name: /New Meeting/ }).first().click(); await pg.waitForTimeout(400); const h = new Date().getHours(), s = h < 10 || h >= 23 ? 10 : h + 1, f = (x) => `${x % 12 || 12}:00 ${x % 24 >= 12 ? "PM" : "AM"}`; const r = [await read(S), await read(E)]; await pg.getByRole("button", { name: "Cancel" }).last().click(); return r.join() === [f(s), f(s + 1)].join() || r; });
    // Edit
    const card = () => pg.locator("div.rounded-2xl", { has: pg.locator("h3, h4", { hasText: TAG + " one" }) }).last();
    await step("CT10", "Edit shows the saved times; a later start moves the end; saved as shown", async () => {
      await card().getByTitle("Edit event").click(); await pg.waitForTimeout(600); const s = [await read("edit-start-time"), await read("edit-end-time")];
      await set("edit-start-time", "6", "10"); const e = await read("edit-end-time"), am = await id("edit-end-time-am").isDisabled(); await set("edit-end-time", "8", "20"); await pg.screenshot({ path: OUT + "edit-" + who + ".png" }); await submit();
      const x = await ev(TAG + " one"); return (s.join() === "3:30 PM,3:50 PM" && e === "7:30 PM" && am && local(x.startTime) === day(1) + " 18:10" && local(x.endTime) === day(1) + " 20:20") || { s, e, am, x };
    });
    await step("CT11", "Delete removes the meeting", async () => { await card().getByTitle("Remove event").click(); await pg.waitForTimeout(2500); return !(await ev(TAG + " one")); });
    await step("CT12", "Both time pickers fit a phone", async () => { await pg.setViewportSize({ width: 375, height: 700 }); await openNew(TAG + " phone"); const r = await id(E + "-pm").evaluate((e) => e.getBoundingClientRect().right); await pg.screenshot({ path: OUT + "phone-" + who + ".png" }); return r <= 375 || r; });
    await pg.setViewportSize({ width: 1366, height: 900 });
    // Today, with the browser's clock at a fixed time
    const clockAt = async (h, m) => { const d = new Date(); d.setHours(h, m, 0, 0); await pg.clock.setFixedTime(d); await pg.goto(B + "/calendar"); await pg.waitForTimeout(2500); await pg.getByRole("button", { name: /New Meeting/ }).first().click(); await pg.waitForTimeout(400); };
    await step("CT15", "At 3:20 PM a new meeting offers 4 to 5 PM, and hours already over are disabled", async () => { await clockAt(15, 20); const r = [await read(S), await read(E), await id(S + "-am").isDisabled(), (await off(S)).join()]; await pg.screenshot({ path: OUT + "today-" + who + ".png" }); return r.join("|") === "4:00 PM|5:00 PM|true|1,2,12" || r; });
    await step("CT16", "Choosing the current hour gives the current minute, never an earlier one", async () => { await hour(S).selectOption("3"); const r = await read(S), o = await min(S).locator("option:disabled").count(); return (r === "3:20 PM" && o === 20) || { r, o }; });
    await step("CT17", "A morning time chosen for tomorrow moves ahead when the date goes back to today", async () => { await id("event-start-date").fill(day(1)); await set(S, "9", "00", "am"); const a = await read(S); await id("event-start-date").fill(day(0)); const z = [await read(S), await read(E)]; return (a === "9:00 AM" && z.join() === "4:00 PM,5:00 PM") || { a, z }; });
    await step("CT18", "Early morning offers 10 AM; 11:30 PM offers tomorrow 10 AM", async () => { await clockAt(7, 5); const a = [await read(S), await id("event-start-date").inputValue()]; await clockAt(23, 30); const z = [await read(S), await id("event-start-date").inputValue()]; return (a.join() === "10:00 AM," + day(0) && z.join() === "10:00 AM," + day(1)) || { a, z }; });
    await pg.clock.setSystemTime(new Date());
    // A new meeting is always brought into view: many meetings, "Show past" open and a search typed
    const me = await p.user.findUnique({ where: { id: who === "admin" ? "user-admin-alpha" : "user-employee-alpha" } });
    for (let i = 0; i < 14; i++) await p.event.create({ data: { accountId: me.accountId, createdById: me.id, title: TAG + " fill" + i, startTime: new Date(Date.now() + 36e5 + i * 6e4), endTime: new Date(Date.now() + 72e5 + i * 6e4) } });
    await p.event.create({ data: { accountId: me.accountId, createdById: me.id, title: TAG + " over", startTime: new Date(Date.now() - 72e5), endTime: new Date(Date.now() - 36e5) } });
    await step("CT19", "A new meeting shows at once, even from Show past with a search, and on a later page", async () => {
      await pg.goto(B + "/calendar"); await pg.waitForTimeout(2500); await pg.getByText(/Show past/).click(); const s = pg.getByPlaceholder(/Search by title/); await s.click(); await pg.keyboard.type("over"); await pg.waitForTimeout(300);
      const past = await pg.getByText(TAG + " over").count(); await openNew(TAG + " seen"); await submit(); await pg.waitForTimeout(500); await pg.screenshot({ path: OUT + "seen-" + who + ".png" });
      const card2 = pg.locator("div.rounded-2xl.ring-2", { hasText: TAG + " seen" }); return (past === 1 && (await card2.count()) === 1 && (await s.inputValue()) === "" && /Upcoming/i.test(await pg.locator("main h2").first().innerText())) || { past, n: await card2.count(), t: (await pg.locator("main").innerText()).slice(0, 300) };
    });
    await step("CT20", "Server: a start earlier today is refused, now and later are accepted; a running meeting can still be edited", async () => {
      const api = (m, path, body) => pg.evaluate(async ([m, path, body]) => { const r = await fetch(path, { method: m, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); return { s: r.status, b: await r.json() }; }, [m, path, body]);
      const t = (min) => new Date(Date.now() + min * 6e4).toISOString(), proj = who === "emp" ? "proj-bakery-redesign" : undefined, mk = (a, z) => api("POST", "/api/events", { title: TAG + " api", startTime: t(a), endTime: t(z), projectId: proj });
      const bad = await mk(-60, -10), running = await mk(-60, 60), now = await mk(-1, 59), later = await mk(30, 90), eid = later.b.event?.id;
      await p.event.update({ where: { id: eid }, data: { startTime: new Date(t(-60)) } }); const keep = (await p.event.findUnique({ where: { id: eid } })).startTime.toISOString();
      const title = await api("PUT", "/api/events/" + eid, { title: TAG + " api2", startTime: keep, endTime: t(90) }), moved = await api("PUT", "/api/events/" + eid, { startTime: t(-30) }), fwd = await api("PUT", "/api/events/" + eid, { startTime: t(10) });
      const r = [bad, running, now, later, title, moved, fwd].map((x) => x.s).join(); return (r === "400,400,200,200,200,400,200" && /already passed|past date/.test(bad.b.error)) || { r, bad: bad.b, moved: moved.b };
    });
    await step("CT13", "No page errors", async () => errs.length === 0 || errs);
    await p.event.deleteMany({ where: { title: { contains: TAG } } });
    await c.close();
  }
  const r = await fetch(B + "/api/events", { method: "POST", headers: { "Content-Type": "application/json", Cookie: "ch_session=" + T.admin }, body: JSON.stringify({ title: TAG + " bad", startTime: day(1) + "T15:00:00Z", endTime: day(1) + "T11:00:00Z" }) });
  const ok = r.status === 400 && !(await p.event.findFirst({ where: { title: TAG + " bad" } })); results.push(ok); console.log((ok ? "PASS" : "FAIL") + " [CT14] The server also refuses an end before the start");
  await b.close(); await p.$disconnect();
  console.log(`CALENDAR TIMES ${results.filter(Boolean).length}/${results.length} passed`);
})().catch((e) => { console.log("CRASH", e.message); process.exit(1); });
