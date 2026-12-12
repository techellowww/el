// Timer through the real UI as the Employee: screen-share rules, refresh, navigation, inactivity (10 + 5 minutes,
// driven with Playwright's clock on the production build), tab close and stop. Each step checks the database.
if (!/el_app_qa/.test(process.env.DATABASE_URL || "")) { console.error("refusing: not the QA database"); process.exit(1); }
const { chromium } = require("D:/el/frontend/node_modules/playwright");
const { T, p, call } = require("../api/lib.js");
const fs = require("fs");
const B = "http://localhost:3100", OUT = __dirname + "/../results/timerui/"; fs.mkdirSync(OUT, { recursive: true });
const EMP = "user-employee-alpha", P = "proj-bakery-redesign";
const results = []; let pg;
const step = async (id, name, fn) => {
  try { const r = await fn(); const ok = r === true; results.push(ok); console.log((ok ? "PASS" : "FAIL") + ` [${id}] ${name}` + (ok ? "" : " -> " + String(r).slice(0, 300))); }
  catch (e) { results.push(false); console.log(`FAIL [${id}] ${name} -> ${e.message.split("\n")[0].slice(0, 200)}`); }
  await pg?.screenshot({ path: OUT + id + ".png" }).catch(() => {});
};
const running = () => p.timeEntry.findFirst({ where: { userId: EMP, isRunning: true }, orderBy: { startedAt: "desc" } });
const stopAll = () => p.timeEntry.updateMany({ where: { userId: EMP, isRunning: true }, data: { isRunning: false, stoppedAt: new Date() } });
const body = () => pg.locator("body").innerText();
const flags = ["--auto-select-desktop-capture-source=Entire screen", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"];

async function startFromDashboard() {
  const sel = pg.locator("select").first();
  const val = await sel.locator("option").evaluateAll((os, pid) => (os.find((o) => o.value === pid || o.value.startsWith(pid + "::")) || {}).value, P);
  await sel.selectOption(val);
  await pg.getByRole("button", { name: "Start Timer" }).first().click();
  await pg.waitForTimeout(1500);
  const c = pg.getByRole("button", { name: /Share|Allow|Continue|Start/ }).last();
  if (await c.isVisible().catch(() => false)) { await c.click(); }
  await pg.waitForTimeout(3000);
}

(async () => {
  await stopAll();
  await p.timeEntry.deleteMany({ where: { userId: EMP, description: { contains: "[QA-timerui]" } } });
  const b = await chromium.launch({ channel: "chrome", args: flags });

  // ---- 1. Declining screen sharing: no timer
  let ctx = await b.newContext({ viewport: { width: 1366, height: 900 } });
  await ctx.addCookies([{ name: "ch_session", value: T.emp, url: B }]);
  await ctx.addInitScript(() => {
    navigator.mediaDevices.getDisplayMedia = () => Promise.reject(new DOMException("Permission denied", "NotAllowedError"));
  });
  pg = await ctx.newPage();
  await pg.goto(B + "/dashboard"); await pg.waitForTimeout(3000);
  await step("TU1", "Declining screen sharing does not start the timer (nothing saved)", async () => {
    await startFromDashboard();
    const r = await running();
    const t = await body();
    return !r && /share|screen|permission/i.test(t) ? true : `running=${!!r}`;
  });
  await ctx.close();

  // ---- 2. Accepting: timer starts and survives navigation
  ctx = await b.newContext({ viewport: { width: 1366, height: 900 } });
  await ctx.addCookies([{ name: "ch_session", value: T.emp, url: B }]);
  pg = await ctx.newPage();
  const errs = []; pg.on("pageerror", (e) => errs.push(e.message));
  await pg.goto(B + "/dashboard"); await pg.waitForTimeout(3000);
  let timerId = null;
  await step("TU2", "After sharing the screen the timer starts on the server", async () => {
    await startFromDashboard();
    const r = await running(); timerId = r?.id;
    return r && r.projectId === P && !r.pausedAt && /Stop/.test(await body()) ? true : `running=${!!r}`;
  });
  await step("TU3", "Timer keeps running across pages (same entry, time keeps counting)", async () => {
    const a1 = (await call("emp", "GET", "/api/time")).b.activeTimer?.activeSeconds;
    // In-app navigation (menu links), as a user moves around; a full page load counts as a refresh (TU4)
    for (const path of ["/projects", "/time-sheet", "/calendar", "/dashboard"]) { await pg.locator(`a[href="${path}"]`).first().click(); await pg.waitForURL("**" + path, { timeout: 15000 }); await pg.waitForTimeout(1200); }
    const r = await running();
    const a2 = (await call("emp", "GET", "/api/time")).b.activeTimer?.activeSeconds;
    return r?.id === timerId && !r.pausedAt && a2 > a1 ? true : `same=${r?.id === timerId} paused=${!!r?.pausedAt} ${a1}->${a2}`;
  });
  await step("TU4", "Refreshing the page pauses the timer until the screen is shared again", async () => {
    await pg.reload(); await pg.waitForTimeout(3000);
    const r = await running();
    const a1 = (await call("emp", "GET", "/api/time")).b.activeTimer?.activeSeconds;
    await pg.waitForTimeout(2500);
    const a2 = (await call("emp", "GET", "/api/time")).b.activeTimer?.activeSeconds;
    return r?.id === timerId && r.pausedAt && a1 === a2 ? true : `paused=${!!r?.pausedAt} ${a1}->${a2}`;
  });
  await step("TU5", "Sharing again resumes the same timer and keeps the paused time out", async () => {
    const btn = pg.getByRole("button", { name: /Resume|Share|Re-share|Continue/ }).first();
    await btn.click(); await pg.waitForTimeout(1500);
    const c = pg.getByRole("button", { name: /Share|Allow|Continue|Resume/ }).last();
    if (await c.isVisible().catch(() => false)) await c.click().catch(() => {});
    await pg.waitForTimeout(3000);
    const r = await running();
    return r?.id === timerId && !r.pausedAt && r.pausedSeconds >= 2 ? true : `paused=${!!r?.pausedAt} pausedSeconds=${r?.pausedSeconds}`;
  });
  await step("TU5b", "If the stop request fails, the timer and screen share stay as they were", async () => {
    await pg.evaluate(() => { window.__trackEnded = false; });
    let blocked = 0;
    await pg.route("**/api/time", (route) => {
      const post = route.request().method() === "POST" && /"action":"STOP"/.test(route.request().postData() || "");
      if (post) { blocked++; return route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "[QA] simulated server failure" }) }); }
      return route.continue();
    });
    await pg.getByRole("button", { name: /Stop/ }).first().click(); await pg.waitForTimeout(1200);
    const confirm = pg.getByRole("button", { name: /Stop|Confirm|Yes/ }).last();
    if (await confirm.isVisible().catch(() => false)) await confirm.click().catch(() => {});
    await pg.waitForTimeout(3000);
    await pg.unroute("**/api/time");
    const r = await running();
    const t = await body();
    const noReshare = !/share your screen again|re-share|resume/i.test(t);
    return blocked > 0 && r?.id === timerId && !r.pausedAt && /Stop/.test(t) && noReshare ? true : JSON.stringify({ blocked, running: r?.id === timerId, paused: !!r?.pausedAt, noReshare });
  });
  await step("TU6","Stopping saves one finished entry with matching start, end and duration", async () => {
    await pg.getByRole("button", { name: /Stop/ }).first().click(); await pg.waitForTimeout(1500);
    const confirm = pg.getByRole("button", { name: /Stop|Confirm|Yes/ }).last();
    if (await confirm.isVisible().catch(() => false)) await confirm.click().catch(() => {});
    await pg.waitForTimeout(3000);
    const e = await p.timeEntry.findUnique({ where: { id: timerId } });
    const wall = Math.round((e.stoppedAt - e.startedAt) / 1000);
    const okDur = e && !e.isRunning && e.durationSeconds > 0 && Math.abs(wall - e.pausedSeconds - e.durationSeconds) <= 2;
    return okDur && !(await running()) ? true : JSON.stringify({ run: e?.isRunning, dur: e?.durationSeconds, wall, paused: e?.pausedSeconds });
  });
  await step("TU7", "No page errors during the timer flow", async () => (errs.length ? errs.slice(0, 2).join(" | ") : true));
  await ctx.close();

  // ---- 3. Closing the tab: the server pauses the timer at once (and finalizes it when heartbeats stop)
  ctx = await b.newContext({ viewport: { width: 1366, height: 900 } });
  await ctx.addCookies([{ name: "ch_session", value: T.emp, url: B }]);
  pg = await ctx.newPage();
  await pg.goto(B + "/dashboard"); await pg.waitForTimeout(3000);
  await startFromDashboard();
  const closingId = (await running())?.id;
  await pg.close({ runBeforeUnload: true });
  await new Promise((r) => setTimeout(r, 2500));
  pg = null;
  await step("TU8", "Closing the tab pauses the timer on the server straight away", async () => {
    const e = await p.timeEntry.findUnique({ where: { id: closingId } });
    return e && (e.pausedAt || !e.isRunning) ? true : `running=${e?.isRunning} paused=${!!e?.pausedAt}`;
  });
  await p.timeEntry.update({ where: { id: closingId }, data: { lastActivityAt: new Date(Date.now() - 10 * 60000) } });
  await call("emp", "GET", "/api/time");
  await step("TU9", "With no heartbeat the server stops the timer by itself", async () => {
    const e = await p.timeEntry.findUnique({ where: { id: closingId } });
    return e && !e.isRunning && e.stoppedAt ? true : `running=${e?.isRunning}`;
  });
  await ctx.close();

  // ---- 4. Inactivity: warning after 10 minutes, auto-stop 5 minutes later; activity resets it
  ctx = await b.newContext({ viewport: { width: 1366, height: 900 } });
  await ctx.addCookies([{ name: "ch_session", value: T.emp, url: B }]);
  pg = await ctx.newPage();
  await pg.clock.install();
  await pg.goto(B + "/dashboard"); await pg.waitForTimeout(3000);
  await startFromDashboard();
  const idleId = (await running())?.id;
  const keepAlive = () => p.timeEntry.update({ where: { id: idleId }, data: { lastActivityAt: new Date() } });
  await step("TU10", "No warning before 10 minutes without input", async () => {
    await pg.clock.fastForward("09:00"); await keepAlive(); await pg.waitForTimeout(800);
    return !/inactiv|still (there|working)|are you/i.test(await body()) && (await running())?.id === idleId ? true : "warning shown too early";
  });
  await step("TU11", "A warning appears after 10 minutes without keyboard or mouse input", async () => {
    await pg.clock.fastForward("01:30"); await keepAlive(); await pg.waitForTimeout(1000);
    return /inactiv|still (there|working)|are you/i.test(await body()) ? true : "no warning";
  });
  await step("TU12", "Answering the warning keeps the timer and restarts the count", async () => {
    const keep = pg.getByRole("button", { name: /Keep|Continue|still|Resume|I'm here/i }).first();
    await keep.click(); await pg.waitForTimeout(800);
    await pg.clock.fastForward("06:00"); await keepAlive(); await pg.waitForTimeout(800);
    const r = await running();
    return r?.id === idleId && !/Auto-stopped/.test(r.description || "") ? true : `running=${r?.id === idleId}`;
  });
  await step("TU13", "With no answer, the timer is stopped 5 minutes after the warning", async () => {
    await pg.clock.fastForward("04:30"); await keepAlive(); await pg.waitForTimeout(800); // warning again at 10 min idle
    await pg.clock.fastForward("05:30"); await pg.waitForTimeout(4000);
    const e = await p.timeEntry.findUnique({ where: { id: idleId } });
    return e && !e.isRunning && /inactivity/i.test(e.description || "") ? true : `running=${e?.isRunning} note=${(e?.description || "").slice(0, 80)}`;
  });
  await ctx.close();
  await b.close();
  await stopAll();
  const pass = results.filter(Boolean).length;
  console.log(`TIMER UI ${pass}/${results.length} passed`);
  await p.$disconnect();
})().catch(async (e) => { console.log("CRASH", e); await p.$disconnect(); process.exit(1); });
