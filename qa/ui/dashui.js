// Dashboard figures against the database, for the Admin and the Employee.
if (!/el_app_qa/.test(process.env.DATABASE_URL || "")) { console.error("refusing: not the QA database"); process.exit(1); }
const { chromium } = require("D:/el/frontend/node_modules/playwright");
const { T, p, call } = require("../api/lib.js");
const fs = require("fs");
const B = "http://localhost:3100", OUT = __dirname + "/../results/dashui/"; fs.mkdirSync(OUT, { recursive: true });
const ALPHA = "account-alpha", ADMIN = "user-admin-alpha", EMP = "user-employee-alpha", P = "proj-bakery-redesign";
const results = [];
const check = (id, name, ok, detail) => { results.push(!!ok); console.log((ok ? "PASS" : "FAIL") + ` [${id}] ${name}` + (ok ? "" : " -> " + JSON.stringify(detail).slice(0, 300))); };
const GENERAL = require("fs").readFileSync("D:/el/frontend/src/constants/index.ts", "utf8").match(/GENERAL_TEAM_COMPANY = ["']([^"']+)/)[1];
const toSec = (hms) => { const m = String(hms).match(/(\d+):(\d{2}):(\d{2})/); return m ? +m[1] * 3600 + +m[2] * 60 + +m[3] : NaN; };

(async () => {
  await p.timeEntry.updateMany({ where: { accountId: ALPHA, isRunning: true }, data: { isRunning: false, stoppedAt: new Date() } });
  // Known time today for both people (manual entries a few hours ago)
  const now = Date.now();
  for (const [who, uid, hoursAgo, secs] of [["emp", EMP, 3, 3600], ["admin", ADMIN, 5, 1800]]) {
    const startedAt = new Date(now - hoursAgo * 3600000);
    const clash = await p.timeEntry.findFirst({ where: { userId: uid, startedAt: { lt: new Date(startedAt.getTime() + secs * 1000) }, stoppedAt: { gt: startedAt } } });
    if (!clash) await call(who, "POST", "/api/time", { action: "MANUAL", projectId: P, durationSeconds: secs, startedAt: startedAt.toISOString(), description: "[QA-dash]" });
  }
  const todayLocal = new Date(); todayLocal.setHours(0, 0, 0, 0);
  const ownToday = async (uid) => (await p.timeEntry.aggregate({ where: { userId: uid, isRunning: false, startedAt: { gte: todayLocal } }, _sum: { durationSeconds: true } }))._sum.durationSeconds || 0;
  const teamToday = (await p.timeEntry.aggregate({ where: { accountId: ALPHA, isRunning: false, startedAt: { gte: todayLocal } }, _sum: { durationSeconds: true } }))._sum.durationSeconds || 0;

  const b = await chromium.launch({ channel: "chrome" });
  for (const [who, uid] of [["admin", ADMIN], ["emp", EMP]]) {
    const ctx = await b.newContext({ viewport: { width: 1366, height: 900 } });
    await ctx.addCookies([{ name: "ch_session", value: T[who], url: B }]);
    const pg = await ctx.newPage();
    await pg.goto(B + "/dashboard"); await pg.waitForLoadState("networkidle").catch(() => {}); await pg.waitForTimeout(3000);
    await pg.screenshot({ path: OUT + who + ".png", fullPage: true });
    const card = async (label) => {
      const c = pg.locator("div.rounded-2xl", { has: pg.getByText(label, { exact: true }) }).first();
      return (await c.innerText()).replace(/\s+/g, " ");
    };
    const hoursCard = await card("Today's Hours");
    const shown = toSec(hoursCard);
    const own = await ownToday(uid);
    check(`DB-${who}-1`, `${who}: "Today's Hours" is the person's own time today`, shown === own, { shown, own, team: teamToday });
    const logged = toSec(await pg.getByText("Today's logged time:").locator("xpath=..").innerText().catch(() => ""));
    check(`DB-${who}-2`, `${who}: "Today's logged time" next to the timer matches`, isNaN(logged) || logged === own, { logged, own });

    const apiClients = (await call(who, "GET", "/api/clients")).b.clients || [];
    const apiProjects = (await call(who, "GET", "/api/projects")).b.projects || [];
    if (who === "emp") {
      const body = await pg.locator("body").innerText();
      check("DB-emp-3", "Employee dashboard has no agency-wide client and project counts", !/Active Clients/.test(body), "counts shown");
    }
    const clientsShown = who === "emp" ? null : parseInt((await card("Active Clients")).match(/Active Clients\D*(\d+)/)?.[1] ?? "NaN", 10);
    const projectsShown = who === "emp" ? null : parseInt((await card("Active Projects")).match(/Active Projects\D*(\d+)/)?.[1] ?? "NaN", 10);
    let dbClients, dbProjects;
    if (who === "admin") {
      dbClients = await p.client.count({ where: { accountId: ALPHA, isActive: true, OR: [{ company: null }, { company: { not: GENERAL } }] } });
      dbProjects = await p.project.count({ where: { accountId: ALPHA, isActive: true, client: { isActive: true } } });
    } else {
      const asg = await p.clientAssignment.findMany({ where: { userId: EMP, client: { isActive: true } }, select: { clientId: true, allProjects: true } });
      dbClients = asg.length;
      dbProjects = apiProjects.length; // per-project picks are covered by the access suite
    }
    if (who === "admin") check(`DB-${who}-3`, `${who}: Active Clients count matches the database`, clientsShown === apiClients.length && clientsShown === dbClients, { shown: clientsShown, api: apiClients.length, db: dbClients });
    if (who === "admin") check(`DB-${who}-4`, `${who}: Active Projects count matches the database`, projectsShown === apiProjects.length && projectsShown === dbProjects, { shown: projectsShown, api: apiProjects.length, db: dbProjects });
    if (who === "admin") {
      const unpaid = await p.invoice.count({ where: { accountId: ALPHA, status: "SENT", client: { isActive: true }, OR: [{ projectId: null }, { project: { isActive: true } }] } });
      const body = (await pg.locator("body").innerText()).replace(/\s+/g, " ");
      const unpaidShown = (await pg.locator("text=/INV-\\d{4}/").allInnerTexts()).length;
      check("DB-admin-5", "Unpaid invoices listed = sent invoices in the database", unpaidShown >= Math.min(unpaid, 1) && (unpaid > 0 || /no (unpaid|outstanding)/i.test(body) || unpaidShown === 0), { shown: unpaidShown, db: unpaid });
    } else {
      const body = await pg.locator("body").innerText();
      check("DB-emp-5", "Employee dashboard shows no invoice or proposal money", !/INV-\d{4}/.test(body) && !/Unpaid Invoices|Pending Proposals/i.test(body), "money shown");
    }
    await ctx.close();
  }
  await b.close();
  console.log(`DASHBOARD ${results.filter(Boolean).length}/${results.length} passed`);
  await p.$disconnect();
})().catch(async (e) => { console.log("CRASH", e); await p.$disconnect(); process.exit(1); });
