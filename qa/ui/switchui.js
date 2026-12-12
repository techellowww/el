// Same browser, two tabs: Alex tracks time in tab A, a second person tries to sign in in tab B.
if (!/el_app_qa/.test(process.env.DATABASE_URL || "")) { console.error("refusing: not the QA database"); process.exit(1); }
const { chromium } = require("D:/el/frontend/node_modules/playwright");
const { T } = require("../api/api.js");
const { PrismaClient } = require("D:/el/frontend/src/generated/prisma-client");
const fs = require("fs"); const p = new PrismaClient();
const users = JSON.parse(fs.readFileSync(process.argv[2] || __dirname + "/../results/qa_users.json", "utf8"));
const ALEX = users.find((u) => u.id === "user-employee-alpha"), E1 = users.find((u) => u.id === "fda34816-3a0c-488a-acac-3a7f91401d80");
const B = "http://localhost:3100", OUT = __dirname + "/../results/switchui/"; fs.mkdirSync(OUT, { recursive: true });
const res = []; const ok = (id, n, pass, x = "") => { res.push(pass); console.log((pass ? "PASS" : "FAIL") + " [" + id + "] " + n + (x ? " -> " + x : "")); };
(async () => {
  await p.timeEntry.updateMany({ where: { userId: { in: [ALEX.id, E1.id] }, isRunning: true }, data: { isRunning: false, stoppedAt: new Date() } });
  const b = await chromium.launch({ channel: "chrome", args: ["--auto-select-desktop-capture-source=Entire screen", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] });
  const ctx = await b.newContext({ viewport: { width: 1300, height: 850 } });
  await ctx.addCookies([{ name: "ch_session", value: T.emp, url: B }]);
  const errs = [];
  const tab = async () => { const pg = await ctx.newPage(); pg.on("dialog", (d) => d.accept()); pg.on("pageerror", (e) => errs.push(e.message)); return pg; };
  const tabA = await tab();
  await tabA.goto(B + "/dashboard"); await tabA.waitForTimeout(3000);
  await tabA.getByRole("button", { name: "Start Timer" }).first().click(); await tabA.waitForTimeout(1500);
  const c = tabA.getByRole("button", { name: /Share|Allow|Continue|Start/ }).last(); if (await c.isVisible().catch(() => false)) { await c.click(); await tabA.waitForTimeout(2500); }
  ok("B1", "Alex's timer runs in tab A", (await tabA.locator("body").innerText()).includes("Stop"));

  // Tab B: second person opens the sign-in page
  const tabB = await tab();
  await tabB.goto(B + "/login"); await tabB.waitForTimeout(2000);
  const notice = tabB.getByTestId("timer-running-notice");
  ok("B2", "Sign-in page warns that Alex's timer is running", (await notice.count()) === 1 && /Alex/.test(await notice.innerText()));
  await tabB.screenshot({ path: OUT + "1-login-warning.png" });
  await tabB.locator("input[type=email]").fill(E1.email); await tabB.locator("input[type=password]").fill("Qa-switch-pass-1");
  await tabB.getByRole("button", { name: /Sign in|Log in|Continue/i }).first().click(); await tabB.waitForTimeout(2000);
  const bText = await tabB.locator("body").innerText();
  ok("B3", "Sign-in refused with a clear message", /timer is running/i.test(bText) && tabB.url().includes("/login"));
  await tabB.screenshot({ path: OUT + "2-login-refused.png" });
  await tabA.waitForTimeout(3000);
  ok("B4", "Tab A is untouched: still Alex, timer still running", (await tabA.locator("body").innerText()).includes("Stop") && /Alex/.test(await tabA.locator("body").innerText()));
  ok("B5", "Server: Alex timer still running", (await p.timeEntry.count({ where: { userId: ALEX.id, isRunning: true } })) === 1);

  // Alex stops his timer, then the second person signs in
  await tabA.getByRole("button", { name: /Stop/ }).first().click(); await tabA.waitForTimeout(2500);
  const confirmStop = tabA.getByRole("button", { name: /Stop|Confirm|Yes/ }).last(); if (await confirmStop.isVisible().catch(() => false)) { await confirmStop.click().catch(() => {}); await tabA.waitForTimeout(2000); }
  ok("B6", "Alex stopped his timer", (await p.timeEntry.count({ where: { userId: ALEX.id, isRunning: true } })) === 0);
  await tabB.reload(); await tabB.waitForTimeout(2000);
  ok("B7", "Sign-in page now says who is signed in, without the warning", (await tabB.getByTestId("timer-running-notice").count()) === 0 && /Signed in as/.test(await tabB.locator("body").innerText()));
  await tabB.locator("input[type=email]").fill(E1.email); await tabB.locator("input[type=password]").fill("Qa-switch-pass-1");
  await tabB.getByRole("button", { name: /Sign in|Log in|Continue/i }).first().click(); await tabB.waitForTimeout(3500);
  ok("B8", "Second person signs in and lands on their dashboard", tabB.url().includes("/dashboard") && /Employee 1/.test(await tabB.locator("body").innerText()));

  // Tab A must not keep acting as Alex
  await tabA.waitForTimeout(2500);
  const aText = await tabA.locator("body").innerText();
  ok("B9", "Tab A moved to the sign-in page with an explanation", tabA.url().includes("/login?switched=1") && /another person signed in/i.test(aText), tabA.url());
  await tabA.screenshot({ path: OUT + "3-tabA-switched.png" });

  // Phone layout of the warning
  const ph = await ctx.newPage(); await ph.setViewportSize({ width: 375, height: 800 });
  await ph.goto(B + "/login"); await ph.waitForTimeout(1500);
  ok("B10", "Sign-in page fits a phone screen", !(await ph.evaluate(() => document.documentElement.scrollWidth > innerWidth)));
  await ph.screenshot({ path: OUT + "4-phone.png" });
  ok("B11", "No page errors", errs.length === 0, errs.slice(0, 3).join(" | "));
  console.log("\n" + res.filter(Boolean).length + "/" + res.length + " passed");
  await b.close(); await p.$disconnect();
})().catch((x) => { console.error("CRASH", x); process.exit(1); });
