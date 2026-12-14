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
      const stops = await Bp.getByRole("button", { name: /^Stop/ }).count();
      const note = await Bp.getByTestId("sidebar-timer-other-device").isVisible().catch(() => false);
      const pageNote = await Bp.getByTestId("timer-other-device-note").count();
      return /only be stopped from that device/.test(banner) && stops === 0 && note && pageNote > 0 ? true : { banner: banner.slice(0, 80), stops, note, pageNote };
    }, Bp);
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

  await step("DV6", "No page errors on either computer", async () => (A.errs.length + Bp.errs.length === 0 ? true : [...A.errs, ...Bp.errs]));
  await stopAll();
  await b.close();
  console.log(`DEVICES ${results.filter(Boolean).length}/${results.length} passed`);
  await p.$disconnect();
})().catch(async (e) => { console.log("CRASH", e.message); await stopAll(); process.exit(1); });
