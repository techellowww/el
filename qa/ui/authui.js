// Sign-in and sessions through the real pages: login form, show password, refresh, two tabs, sign-out, the back button,
// direct addresses without a session, a tampered cookie, a password changed elsewhere, and pages each role may not open.
if (!/el_app_qa/.test(process.env.DATABASE_URL || "")) { console.error("refusing: not the QA database"); process.exit(1); }
const pw = require("D:/el/frontend/node_modules/playwright");
const { p } = require("../api/lib.js");
const bcrypt = require("D:/el/frontend/node_modules/bcryptjs");
const fs = require("fs");
const FF = process.env.QA_BROWSER === "firefox";
const B = "http://localhost:3100", OUT = __dirname + "/../results/auth/";
fs.mkdirSync(OUT, { recursive: true });
const results = [];
let shot = null;
const check = async (id, name, ok, info) => {
  results.push(!!ok);
  console.log((ok ? "PASS" : "FAIL") + ` [${id}] ${name}` + (ok ? "" : " -> " + JSON.stringify(info ?? null).slice(0, 400)));
  if (!ok && shot) await shot.screenshot({ path: OUT + id + ".png" }).catch(() => {});
};
const ADMIN_ONLY = ["/clients", "/employees", "/invoices", "/proposals", "/mail", "/settings", "/screenshot"];
// Data only an Admin may load (employees may read their assigned clients, office hours and the agency logo)
const ADMIN_API = /\/api\/(invoices|proposals|mail\/|screenshots|settings(\?|$)|notifications)/;
const ALL = ["/dashboard", "/projects", "/calendar", "/time-sheet", "/office-timings", ...ADMIN_ONLY];

(async () => {
  const PW = "Auth-Ui-Test-2026", users = {};
  // Earlier runs' wrong passwords would lock these accounts
  await p.auditLog.deleteMany({ where: { action: "LOGIN_FAILED", entityId: { startsWith: "qa-authui" } } });
  for (const [role, email] of [["ADMIN", "qa-authui-admin@clienthub.local"], ["EMPLOYEE", "qa-authui-emp@clienthub.local"]]) {
    await p.user.deleteMany({ where: { email } });
    users[role] = await p.user.create({ data: { accountId: "account-alpha", email, name: `[QA] auth ${role.toLowerCase()}`, role, passwordHash: await bcrypt.hash(PW, 10) } });
  }
  const b = await (FF ? pw.firefox.launch({ channel: "moz-firefox" }) : pw.chromium.launch({ channel: "chrome" }));
  const ctx = async () => b.newContext({ viewport: { width: 1366, height: 860 } });
  const signIn = async (pg, email, password) => {
    await pg.goto(B + "/login"); await pg.getByTestId("login-email").waitFor();
    for (const [id, v] of [["login-email", email], ["login-password", password]]) { const f = pg.getByTestId(id); await f.click(); await pg.keyboard.press("Control+A"); await pg.keyboard.press("Delete"); await pg.keyboard.type(v); }
    await pg.getByTestId("login-submit-btn").click();
  };
  const atLogin = async (pg) => { await pg.waitForURL(/\/login/, { timeout: 12000 }).catch(() => {}); return /\/login/.test(pg.url()); };
  try {
    // Signed out: every page sends you to sign-in, and no data request succeeds
    let c = await ctx(), pg = await c.newPage(); shot = pg;
    const leaked = []; pg.on("response", (r) => { if (r.url().includes("/api/") && r.status() === 200 && !/auth\/(session-status|me)|branding/.test(r.url())) leaked.push(r.url().replace(B, "")); });
    const notLogin = [];
    for (const path of ALL) { await pg.goto(B + path); if (!(await atLogin(pg))) notLogin.push(path); }
    await check("AUI1", "Signed out: every page address leads to the sign-in page", notLogin.length === 0, notLogin);
    await check("AUI2", "Signed out: no data is loaded on the way", leaked.length === 0, leaked);
    // The form
    await pg.goto(B + "/login"); await pg.getByTestId("login-submit-btn").click(); await pg.waitForTimeout(500);
    await check("AUI3", "Empty form: not sent, the browser asks for the email", (await pg.getByTestId("login-email").evaluate((e) => !e.checkValidity())) && /\/login/.test(pg.url()));
    await pg.getByTestId("login-email").click(); await pg.keyboard.type("not-an-email"); await pg.getByTestId("login-password").click(); await pg.keyboard.type("x"); await pg.getByTestId("login-submit-btn").click(); await pg.waitForTimeout(500);
    await check("AUI4", "Badly formed email: not sent", await pg.getByTestId("login-email").evaluate((e) => !e.checkValidity()));
    await signIn(pg, users.ADMIN.email, "Wrong-Pass-1"); await pg.waitForTimeout(2500);
    const wrong = await pg.locator("body").innerText();
    await check("AUI5", "Wrong password: a plain message that does not say which part was wrong", /invalid email or password/i.test(wrong) && /\/login/.test(pg.url()), wrong.slice(0, 200));
    await pg.getByTestId("login-password").click(); await pg.keyboard.press("Control+A"); await pg.keyboard.type("Secret-123");
    const t0 = await pg.getByTestId("login-password").getAttribute("type"); await pg.getByTestId("login-password-toggle").click();
    const t1 = await pg.getByTestId("login-password").getAttribute("type"); await pg.getByTestId("login-password-toggle").click();
    await check("AUI6", "Show / hide password button works", t0 === "password" && t1 === "text" && (await pg.getByTestId("login-password").getAttribute("type")) === "password", { t0, t1 });
    await c.close();

    // Sign in, refresh, second tab, sign out, back button
    c = await ctx(); pg = await c.newPage(); shot = pg;
    await signIn(pg, users.ADMIN.email, PW); await pg.waitForURL(/dashboard/, { timeout: 15000 });
    await check("AUI7", "Correct password opens the dashboard", /dashboard/.test(pg.url()));
    await pg.reload(); await pg.waitForTimeout(2500);
    await check("AUI8", "Refresh keeps you signed in", /dashboard/.test(pg.url()) && (await pg.locator("main").innerText()).length > 50);
    // The sign-in page stays reachable while signed in (it is how you switch accounts); the session is kept
    await pg.goto(B + "/login"); await pg.waitForTimeout(1500); await pg.goto(B + "/projects"); await pg.waitForTimeout(2000);
    await check("AUI9", "Visiting the sign-in page does not end the session", /projects/.test(pg.url()), pg.url());
    const tab2 = await c.newPage(); await tab2.goto(B + "/clients"); await tab2.waitForTimeout(2500);
    await check("AUI10", "A second tab is signed in too", /clients/.test(tab2.url()) && (await tab2.locator("main").innerText()).includes("Clients"));
    // Sign out in the first tab
    await pg.goto(B + "/dashboard"); await pg.waitForTimeout(1500);
    await pg.getByTitle(/Account & Profile options/).first().click(); await pg.waitForTimeout(400);
    await pg.getByRole("button", { name: /Sign Out/ }).first().click();
    await check("AUI11", "Sign out lands on the sign-in page", await atLogin(pg), pg.url());
    await pg.goBack(); await pg.waitForTimeout(2500);
    await check("AUI12", "The back button after signing out does not show the app again", /\/login/.test(pg.url()) || !(await pg.locator("main").innerText().catch(() => "")).includes("Clients"), pg.url());
    await tab2.goto(B + "/projects");
    await check("AUI13", "The other tab is signed out too on its next page", await atLogin(tab2), tab2.url());
    await c.close();

    // Tampered cookie
    c = await ctx(); await c.addCookies([{ name: "ch_session", value: "eyJhbGciOiJIUzI1NiJ9.eyJ1c2VySWQiOiJ4In0.forged", url: B }]); pg = await c.newPage(); shot = pg;
    await pg.goto(B + "/dashboard");
    await check("AUI14", "A forged cookie leads to the sign-in page", await atLogin(pg), pg.url());
    await c.close();

    // Password changed in another browser ends this session
    const c1 = await ctx(), c2 = await ctx(), a1 = await c1.newPage(), a2 = await c2.newPage(); shot = a2;
    await signIn(a1, users.EMPLOYEE.email, PW); await a1.waitForURL(/dashboard/, { timeout: 15000 });
    await signIn(a2, users.EMPLOYEE.email, PW); await a2.waitForURL(/dashboard/, { timeout: 15000 });
    const changed = await a1.evaluate(async (old) => (await fetch("/api/auth/profile", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ currentPassword: old, newPassword: "Auth-Ui-New-2026" }) })).status, PW);
    await a2.waitForTimeout(16000); await a2.goto(B + "/time-sheet");
    await check("AUI15", "After the password is changed in one browser, the other must sign in again", changed === 200 && (await atLogin(a2)), { changed, url: a2.url() });
    await a1.goto(B + "/time-sheet"); await a1.waitForTimeout(2500);
    await check("AUI16", "The browser that changed the password stays signed in", /time-sheet/.test(a1.url()), a1.url());
    await c1.close(); await c2.close();

    // Employee: admin pages and admin data
    c = await ctx(); pg = await c.newPage(); shot = pg;
    await signIn(pg, users.EMPLOYEE.email, "Auth-Ui-New-2026"); await pg.waitForURL(/dashboard/, { timeout: 15000 });
    const shown = [];
    for (const path of ADMIN_ONLY) {
      const data = []; const on = (r) => { if (ADMIN_API.test(r.url()) && r.status() === 200) data.push(r.url().replace(B, "")); };
      pg.on("response", on); await pg.goto(B + path); await pg.waitForTimeout(2200); pg.off("response", on);
      const txt = await pg.locator("main").innerText().catch(() => "");
      const blocked = !pg.url().includes(path) || /admin access required|only agency administrators|not allowed|forbidden/i.test(txt);
      if (!blocked || data.length) shown.push({ path, url: pg.url().replace(B, ""), data: data.length });
    }
    await check("AUI17", "Employee: every admin page is refused and loads no admin data", shown.length === 0, shown);
    await pg.goto(B + "/office-timings"); await pg.waitForTimeout(2500);
    const saveButtons = await pg.getByRole("button", { name: /save|update/i }).count();
    const put = await pg.evaluate(async () => (await fetch("/api/office-timings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ openingTime: "08:00" }) })).status);
    await check("AUI19", "Employee: office hours are read only (no Save, and the server refuses changes)", saveButtons === 0 && put === 403, { saveButtons, put });
    const nav = await pg.locator("aside a").evaluateAll((a) => a.map((x) => x.getAttribute("href")));
    await check("AUI18", "Employee: the menu has no admin pages", ADMIN_ONLY.every((x) => !nav.includes(x)), nav);
    await c.close();
  } finally {
    await p.user.deleteMany({ where: { email: { startsWith: "qa-authui" } } });
    await b.close(); await p.$disconnect();
    console.log(`AUTH UI ${results.filter(Boolean).length}/${results.length} passed`);
  }
})().catch((e) => { console.log("CRASH", e.message); process.exit(1); });
