// One employee signed in on two computers (two browsers with their own storage). The timer started on
// computer A can only be stopped from A: computer B sees it but has no Stop button, and the server refuses B.
if (!/el_app_qa/.test(process.env.DATABASE_URL || "")) { console.error("refusing: not the QA database"); process.exit(1); }
const { chromium } = require("D:/el/frontend/node_modules/playwright");
const { T, p } = require("../api/lib.js");
const fs = require("fs");
const B = "http://localhost:3100", OUT = __dirname + "/../results/deviceui/"; fs.mkdirSync(OUT, { recursive: true });
const EMP = "user-employee-alpha", P = "proj-bakery-redesign";
const results = [];
const step = async (id, name, fn, shot) => {
  try { const r = await fn(); const ok = r === true; results.push(ok); console.log((ok ? "PASS" : "FAIL") + ` [${id}] ${name}` + (ok ? "" : " -> " + String(r).slice(0, 300))); }
  catch (e) { results.push(false); console.log(`FAIL [${id}] ${name} -> ${e.message.split("\n")[0].slice(0, 200)}`); }
  if (shot) await shot.screenshot({ path: OUT + id + ".png" }).catch(() => {});
};
const running = () => p.timeEntry.findFirst({ where: { userId: EMP, isRunning: true } });
const stopAll = () => p.timeEntry.updateMany({ where: { userId: EMP, isRunning: true }, data: { isRunning: false, stoppedAt: new Date() } });
const flags = ["--auto-select-desktop-capture-source=Entire screen", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"];

async function computer(b, name) {
  const ctx = await b.newContext({ viewport: { width: 1366, height: 900 } });
  await ctx.addCookies([{ name: "ch_session", value: T.emp, url: B }]);
  await ctx.addInitScript((id) => localStorage.setItem("el_device_id", id), "qa-" + name);
  const pg = await ctx.newPage();
  pg.errs = []; pg.on("pageerror", (e) => pg.errs.push(e.message));
  return pg;
}

(async () => {
  await stopAll();
  const b = await chromium.launch({ channel: "chrome", args: flags });
  const A = await computer(b, "computer-a"), Bp = await computer(b, "computer-b");

  // Computer A starts the timer
  await A.goto(B + "/dashboard"); await A.waitForTimeout(3000);
  const sel = A.locator("select").first();
  const val = await sel.locator("option").evaluateAll((os, pid) => (os.find((o) => o.value === pid || o.value.startsWith(pid + "::")) || {}).value, P);
  await sel.selectOption(val);
  await A.getByRole("button", { name: "Start Timer" }).first().click();
  await A.waitForTimeout(1500);
  const c = A.getByRole("button", { name: /Share|Allow|Continue|Start/ }).last();
  if (await c.isVisible().catch(() => false)) await c.click();
  await A.waitForTimeout(3000);
  await step("DV1", "Computer A starts the timer (owned by computer A)", async () => {
    const r = await running();
    return r && r.deviceId === "qa-computer-a" ? true : `running=${JSON.stringify(r && r.deviceId)}`;
  }, A);

  // Computer B signs in and looks around
  for (const path of ["/dashboard", "/time-sheet"]) {
    await Bp.goto(B + path); await Bp.waitForTimeout(3500);
    await step(`DV2${path}`, `Computer B ${path}: other-device notice, no Stop button anywhere`, async () => {
      const banner = await Bp.getByTestId("timer-other-device-banner").innerText().catch(() => "");
      const stops = await Bp.getByRole("button", { name: /^(Stop|Start)\b/ }).count();
      const note = await Bp.getByTestId("sidebar-timer-other-device").isVisible().catch(() => false);
      const pageNote = await Bp.getByTestId("timer-other-device-note").count();
      return /only be stopped from that device/.test(banner) && stops === 0 && note && pageNote > 0 ? true : { banner: banner.slice(0, 80), stops, note, pageNote };
    }, Bp);
  }

  // On a slow connection the page must never claim the timer is stopped while it is still asking the server
  for (const path of ["/dashboard", "/time-sheet", "/projects"]) {
    const S = await computer(b, "computer-b");
    await S.route("**/api/time*", async (r) => { if (r.request().method() === "GET") await new Promise((x) => setTimeout(x, 2500)); await r.continue().catch(() => {}); });
    await S.addInitScript(() => {
      window.__seen = new Set();
      setInterval(() => {
        const t = document.body ? document.body.innerText : "";
        for (const m of t.match(/\bSTOPPED\b|STOPWATCH READY|Timer Idle|AFTER OFFICE HOURS|DAY OFF TODAY/g) || []) window.__seen.add(m);
        for (const x of document.querySelectorAll("button")) if (/^\s*(Start|Stop)\b/.test(x.innerText) && x.getClientRects().length) window.__seen.add("button: " + x.innerText.trim());
      }, 50);
    });
    await S.goto(B + path);
    await step(`DV2 slow${path}`, `Computer B ${path} on a slow connection: never "stopped", never Start or Stop`, async () => {
      await S.getByTestId("timer-other-device-banner").waitFor({ timeout: 20000 }); await S.waitForTimeout(500);
      const seen = await S.evaluate(() => [...window.__seen]);
      return seen.length === 0 ? true : "showed: " + seen.join(", ");
    }, S);
    await S.context().close();
  }

  // Even a forged request from B is refused by the server
  await step("DV3", "Server refuses a STOP sent from computer B; the timer keeps running", async () => {
    const r = await Bp.evaluate(async () => {
      const res = await fetch("/api/time", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "STOP", deviceId: localStorage.getItem("el_device_id") }) });
      return { s: res.status, b: await res.json() };
    });
    const row = await running();
    return r.s === 403 && row && !row.pausedAt ? true : { r, running: !!row };
  });

  // Signing out on B leaves A's timer running
  await step("DV4", "Signing out on computer B does not stop the timer", async () => {
    await Bp.goto(B + "/dashboard"); await Bp.waitForTimeout(2500);
    await Bp.locator("header").getByRole("button").last().click().catch(() => {});
    const out = Bp.getByRole("button", { name: /Sign out|Log out|Logout/i }).first();
    if (!(await out.isVisible().catch(() => false))) return "sign-out button not found";
    await out.click(); await Bp.waitForTimeout(4000);
    const row = await running();
    return row && !row.pausedAt ? true : `running=${!!row}`;
  }, Bp);

  // Computer A still has its Stop button and stops the timer
  await step("DV5", "Computer A stops the timer", async () => {
    await A.bringToFront();
    const btn = A.getByTestId("sidebar-stop-timer");
    if (!(await btn.isVisible())) return "no Stop button on computer A";
    await btn.click(); await A.waitForTimeout(3000);
    return !(await running()) ? true : "still running";
  }, A);

  // Computer C is already open with no timer when computer A starts one
  await stopAll();
  const C = await computer(b, "computer-c");
  await C.goto(B + "/dashboard"); await C.getByTestId("dashboard-start-timer-btn").waitFor({ timeout: 15000 });
  const proj = await p.project.findUnique({ where: { id: P } });
  const startOnA = () => p.timeEntry.create({ data: { accountId: proj.accountId, userId: EMP, projectId: P, clientId: proj.clientId, deviceId: "qa-computer-a", startedAt: new Date(), lastActivityAt: new Date(), isRunning: true } });
  const entry = await startOnA();
  await step("DV7", "Computer C presses Start on an out-of-date page: refused, then it shows the other-device timer", async () => {
    await C.getByTestId("dashboard-start-timer-btn").click(); await C.waitForTimeout(1500);
    const c2 = C.getByRole("button", { name: /Share|Allow|Continue/ }).last();
    if (await c2.isVisible().catch(() => false)) await c2.click();
    await C.waitForTimeout(3500);
    const note = await C.getByTestId("timer-other-device-note").count();
    const msg = await C.getByTestId("timer-message-banner").innerText().catch(() => "");
    const n = await p.timeEntry.count({ where: { userId: EMP, isRunning: true } });
    return note > 0 && n === 1 && /another device/.test(msg) && !/Stop it before/.test(msg) ? true : JSON.stringify({ note, n, msg });
  }, C);
  await step("DV8", "Paused on computer A: computer C is not asked to share its screen", async () => {
    await p.timeEntry.update({ where: { id: entry.id }, data: { pausedAt: new Date(), lastActivityAt: new Date() } });
    await C.goto(B + "/time-sheet"); await C.getByTestId("timer-other-device-note").waitFor({ timeout: 15000 });
    const t = await C.locator("main").innerText();
    return /PAUSED/.test(t) && !/SHARE SCREEN TO RESUME|Share Screen to Resume/.test(t) ? true : t.slice(0, 250);
  }, C);
  await step("DV9", "Timer ends on computer A: computer C says so plainly and offers Start again", async () => {
    await stopAll();
    await C.waitForTimeout(2500); await C.evaluate(() => window.dispatchEvent(new Event("focus"))); await C.waitForTimeout(2500);
    const msg = await C.getByTestId("timer-message-banner").innerText().catch(() => "");
    const start = await C.getByRole("button", { name: /^Start/ }).count();
    return /other device/.test(msg) && !/lost contact|by the server/.test(msg) && start > 0 ? true : JSON.stringify({ msg, start });
  }, C);
  await step("DV10", "Timer starts on computer A: computer C shows it as soon as its window is used", async () => {
    await startOnA();
    await C.waitForTimeout(2200); await C.evaluate(() => window.dispatchEvent(new Event("focus"))); await C.waitForTimeout(2500);
    return (await C.getByTestId("timer-other-device-note").count()) > 0 ? true : "still shows no timer";
  }, C);
  await stopAll();

  await step("DV6", "No page errors on either computer", async () => (A.errs.length + Bp.errs.length + C.errs.length === 0 ? true : [...A.errs, ...Bp.errs, ...C.errs]));
  await stopAll();
  await b.close();
  console.log(`DEVICES ${results.filter(Boolean).length}/${results.length} passed`);
  await p.$disconnect();
})().catch(async (e) => { console.log("CRASH", e.message); await stopAll(); process.exit(1); });
