// Mail: the report preview shows every employee with tracked time, and an empty range, without crashing the page.
if (!/el_app_qa/.test(process.env.DATABASE_URL || "")) { console.error("refusing: not the QA database"); process.exit(1); }
const { chromium } = require("D:/el/frontend/node_modules/playwright");
const { T, p } = require("../api/lib.js");
const fs = require("fs");
const B = "http://localhost:3100", OUT = __dirname + "/../results/mailui/"; fs.mkdirSync(OUT, { recursive: true });
const EMP = "user-employee-alpha", P = "proj-bakery-redesign", TAG = "[QA] report";
const results = [];
const check = (id, name, ok, info) => { results.push(!!ok); console.log((ok ? "PASS" : "FAIL") + ` [${id}] ${name}` + (ok ? "" : " -> " + JSON.stringify(info))); };
(async () => {
  const clean = () => p.timeEntry.deleteMany({ where: { description: { contains: TAG } } });
  await clean();
  // A quiet old day with 2h inside and 30m outside office hours
  const proj = await p.project.findUnique({ where: { id: P } }), emp = await p.user.findUnique({ where: { id: EMP } });
  const add = (h, sec, d) => p.timeEntry.create({ data: { accountId: proj.accountId, userId: EMP, projectId: P, clientId: proj.clientId, description: d, startedAt: new Date(2024, 2, 5, h), stoppedAt: new Date(2024, 2, 5, h, 0, sec), durationSeconds: sec } });
  await add(10, 7200, TAG); await add(20, 1800, `[Overtime] ${TAG}`);

  const b = await chromium.launch({ channel: "chrome" });
  const c = await b.newContext({ viewport: { width: 1366, height: 1000 } });
  await c.addCookies([{ name: "ch_session", value: T.admin, url: B }]);
  const pg = await c.newPage(); const errs = []; pg.on("pageerror", (e) => errs.push(e.message));
  await pg.goto(B + "/mail"); await pg.getByTestId("generate-manual-report-btn").waitFor(); await pg.waitForTimeout(1500);
  const preview = async (from, to) => {
    await pg.getByTestId("manual-report-from-date").fill(from); await pg.getByTestId("manual-report-to-date").fill(to);
    await pg.getByTestId("generate-manual-report-btn").click(); await pg.waitForTimeout(2500);
    return (await pg.getByTestId("generated-report-preview").innerText({ timeout: 4000 }).catch(() => "")).replace(/\u00a0/g, " ");
  };
  let t = await preview("2024-03-05", "2024-03-05");
  check("ML1", "Preview lists the employee by name", t.includes(emp.name), t || errs);
  check("ML2", "Preview totals are right", /2h 30m/.test(t) && /Inside: 2h/.test(t) && /Outside: 30m/.test(t), t);
  check("ML3", "No missing values in the preview", !!t && !/undefined|null|NaN/.test(t), t);
  await pg.getByTestId("generated-report-preview").screenshot({ path: OUT + "preview.png" }).catch(() => {});
  // Layout: opening the preview must not stretch the cards above it, and no card may have a large empty area
  const gap = await pg.evaluate(() => { const card = document.getElementById("save-mail-settings-btn").closest(".rounded-card"); const r = [...card.querySelectorAll("form > div > div")].map((e) => e.getBoundingClientRect()); let g = 0; const btn = document.getElementById("save-mail-settings-btn").getBoundingClientRect(); g = btn.top - Math.max(...r.map((x) => x.bottom).filter((y) => y < btn.top)); return Math.round(g); });
  check("ML7", "Automatic report card has no large blank area while the preview is open", gap < 80, { gap });
  for (const [w, h] of [[1920, 950], [1366, 900], [768, 1024], [375, 800]]) {
    await pg.setViewportSize({ width: w, height: h }); await pg.waitForTimeout(500);
    const over = await pg.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    const cols = await pg.evaluate(() => ["save-mail-settings-btn", "generate-manual-report-btn", "toggle-smtp-config-btn"].map((id) => { const r = document.getElementById(id).closest(".rounded-card").getBoundingClientRect(); return { top: Math.round(r.top + scrollY), bottom: Math.round(r.bottom + scrollY), left: Math.round(r.left), right: Math.round(r.right) }; }));
    console.log("   size", w, JSON.stringify(cols.map((x) => x.bottom)));
    check("ML8 " + w, `Mail fits a ${w}px screen with the preview open`, over <= 1 && cols.every((x) => x.left >= 0 && x.right <= w) && (w < 1024 || Math.abs(cols[0].bottom - cols[2].bottom) < 120), { over, cols });
    await pg.screenshot({ path: OUT + "page-" + w + ".png", fullPage: true });
  }
  await pg.setViewportSize({ width: 1366, height: 1000 });
  await pg.getByTestId("report-view-timesheet").click(); await pg.waitForURL(/time-sheet/); await pg.waitForTimeout(2500);
  const main = await pg.locator("main").innerText();
  check("ML9", "View Timesheet opens the Time Sheet on the report's dates with its entries", (await pg.getByTestId("timesheet-from-date").inputValue()) === "2024-03-05" && (await pg.getByTestId("timesheet-to-date").inputValue()) === "2024-03-05" && main.includes("02:30:00") && main.includes(TAG), main.slice(0, 400));
  await pg.goto(B + "/time-sheet?from=bad&to=2024-03-05"); await pg.waitForTimeout(1500);
  check("ML10", "A broken link falls back to today", (await pg.getByTestId("timesheet-from-date").inputValue()) === (await pg.getByTestId("timesheet-to-date").inputValue()) && (await pg.getByTestId("timesheet-from-date").inputValue()) !== "2024-03-05");
  await pg.goto(B + "/mail"); await pg.getByTestId("generate-manual-report-btn").waitFor(); await pg.waitForTimeout(1500);
  t = await preview("2024-03-06", "2024-03-06");
  check("ML4", "A range without time says so", /No employee activity/.test(t), t);
  t = await preview("2024-01-01", new Date().toISOString().slice(0, 10));
  check("ML5", "A long range with several people works", /Employee Hours Breakdown/i.test(t), t);
  check("ML6", "No page errors", errs.length === 0, errs);
  await clean(); await b.close();
  console.log(`MAIL UI ${results.filter(Boolean).length}/${results.length} passed`); await p.$disconnect();
})().catch((e) => { console.log("CRASH", e.message); process.exit(1); });
