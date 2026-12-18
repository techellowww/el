// Time Sheet: "Time by Project & Task" adds up, lists tasks under their project, and lines up at every screen size.
if (!/el_app_qa/.test(process.env.DATABASE_URL || "")) { console.error("refusing: not the QA database"); process.exit(1); }
const pw = require("D:/el/frontend/node_modules/playwright");
const { T, p } = require("../api/lib.js");
const fs = require("fs");
const FF = process.env.QA_BROWSER === "firefox";
const B = "http://localhost:3100", OUT = __dirname + "/../results/timesummary/", TAG = "[QA] summary";
fs.mkdirSync(OUT, { recursive: true });
const results = [];
const check = (id, name, ok, info) => { results.push(!!ok); console.log((ok ? "PASS" : "FAIL") + ` [${id}] ${name}` + (ok ? "" : " -> " + JSON.stringify(info))); };
(async () => {
  const c0 = await p.client.findUnique({ where: { id: "client-bright-bakery" } });
  const clean = async () => { await p.timeEntry.deleteMany({ where: { description: TAG } }); const old = await p.project.findMany({ where: { name: { contains: TAG } } }); await p.subProject.deleteMany({ where: { projectId: { in: old.map((x) => x.id) } } }); await p.project.deleteMany({ where: { name: { contains: TAG } } }); };
  await clean();
  const mkP = (name) => p.project.create({ data: { accountId: c0.accountId, clientId: c0.id, name: TAG + name } });
  const a = await mkP(" redesign"), b1 = await mkP(" loyalty program with a considerably longer name"), d = await mkP(" small");
  const task = await p.subProject.create({ data: { accountId: c0.accountId, projectId: b1.id, name: "Payment integrate" } });
  const add = (proj, sec, sub) => p.timeEntry.create({ data: { accountId: c0.accountId, userId: "user-employee-alpha", projectId: proj.id, clientId: c0.id, subProjectId: sub, description: TAG, startedAt: new Date(2024, 1, 6, 10), stoppedAt: new Date(2024, 1, 6, 10, 0, sec), durationSeconds: sec } });
  await add(a, 9000); await add(a, 3600); await add(b1, 2400); await add(b1, 960, task.id); await add(d, 40);
  const b = await (FF ? pw.firefox.launch({ channel: "moz-firefox" }) : pw.chromium.launch({ channel: "chrome" }));
  for (const who of ["admin", "emp"]) for (const [w, h] of who === "admin" ? [[1920, 950], [1366, 800], [768, 1000], [375, 760]] : [[1366, 800]]) {
    const c = await b.newContext({ viewport: { width: w, height: h } }); await c.addCookies([{ name: "ch_session", value: T[who], url: B }]);
    const pg = await c.newPage(); const errs = []; pg.on("pageerror", (e) => errs.push(e.message));
    await pg.goto(B + "/time-sheet?from=2024-02-06&to=2024-02-06"); const s = pg.getByTestId("time-by-task"); await s.waitFor({ timeout: 15000 }); await pg.waitForTimeout(800);
    const rows = await s.locator("tbody tr").evaluateAll((e) => e.map((r) => [...r.children].filter((x) => x.offsetParent).map((x) => x.innerText.replace(/\s+/g, " ").trim()))), id = `${who} ${w}`;
    const times = rows.map((r) => r.at(-1)).join();
    check("TS1 " + id, "Projects by most time, tasks under their project, no repeated row without tasks", times === "3h 30m,56m,40m,16m,40s" && rows[0][0].includes("redesign") && rows[3][0].includes("Payment integrate"), rows);
    check("TS2 " + id, "The total adds up", /4h 26m/.test(await s.locator("tfoot").innerText()), await s.locator("tfoot").innerText());
    const g = await s.evaluate((e) => { const card = e.querySelector("table").getBoundingClientRect(), sc = e.querySelector(".list-scroll"); return { w: card.width, full: Math.abs(e.getBoundingClientRect().width - card.width), side: sc.scrollWidth - sc.clientWidth, page: document.documentElement.scrollWidth - innerWidth }; });
    check("TS3 " + id, "Full width, no sideways scrolling", g.full < 20 && g.side <= 1 && g.page <= 1, g);
    if (w >= 768) check("TS4 " + id, "Shares are shown", rows[0].includes("79%") && rows[4].includes("<1%"), rows);
    check("TS5 " + id, "No page errors", errs.length === 0, errs);
    await s.scrollIntoViewIfNeeded(); await pg.screenshot({ path: OUT + who + "-" + w + ".png", fullPage: true }); await s.screenshot({ path: OUT + who + "-" + w + "-section.png" }); await c.close();
  }
  await clean(); await b.close(); await p.$disconnect();
  console.log(`TIME SUMMARY ${results.filter(Boolean).length}/${results.length} passed`);
})().catch((e) => { console.log("CRASH", e.message); process.exit(1); });
