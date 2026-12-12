// Employee end-to-end flows through the real UI, plus public client pages.
if (!/el_app_qa/.test(process.env.DATABASE_URL || "")) { console.error("refusing: not the QA database"); process.exit(1); }
const { chromium } = require("D:/el/frontend/node_modules/playwright");
const { T, call } = require("../api/api.js");
const fs = require("fs");
const B = "http://localhost:3100", OUT = __dirname + "/../results/e2e/"; fs.mkdirSync(OUT, { recursive: true });
const TAG = "QA EMP " + Date.now().toString().slice(-5);
const results = []; let pg, errs = [];
const step = async (id, name, fn) => {
  errs = [];
  try { const extra = await fn(); const bad = errs.filter((e) => !/favicon/.test(e)); const pass = extra !== false && bad.length === 0 && !(typeof extra === "string" && extra.startsWith("!")); results.push([id, pass]); console.log((pass ? "PASS" : "FAIL") + " [" + id + "] " + name + (bad.length ? " -> " + bad.slice(0, 3).join(" | ") : typeof extra === "string" ? " -> " + extra : "")); }
  catch (e) { results.push([id, false]); console.log("FAIL [" + id + "] " + name + " -> " + e.message.split("\n")[0].slice(0, 200)); await pg.screenshot({ path: OUT + "fail-" + id + ".png" }).catch(() => {}); await pg.keyboard.press("Escape").catch(() => {}); }
};
const modal = () => pg.locator(".modal-backdrop, div.fixed.inset-0.z-50").last();
const go = async (p) => { await pg.evaluate((h) => { const a = document.querySelector(`a[href='${h}']`); if (a) { a.click(); return true; } return false; }, p).then(async (clicked) => { if (!clicked) await pg.goto(B + p); }).catch(async () => pg.goto(B + p)); await pg.waitForTimeout(2500); };
(async () => {
  // Setup through the API as admin: a project with a sub task for Alex
  const cl = await call("admin", "POST", "/api/clients", { name: TAG + " Client", email: "qa-emp-" + Date.now() + "@clienthub.local", assignedUserIds: ["user-employee-alpha"] });
  const clientId = (cl.b.client || cl.b).id, portalUrl = cl.b.portalUrl;
  const pr = await call("admin", "POST", "/api/projects", { clientId, name: TAG + " Project" });
  const projectId = (pr.b.project || pr.b).id;
  const st = await call("admin", "POST", `/api/projects/${projectId}/sub-projects`, { name: TAG + " Task" });
  console.log("setup:", cl.s, pr.s, st.s);

  const b = await chromium.launch({ channel: "chrome", args: ["--auto-select-desktop-capture-source=Entire screen", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] });
  const ctx = await b.newContext({ viewport: { width: 1366, height: 900 } });
  await ctx.addCookies([{ name: "ch_session", value: T.emp, url: B }]);
  pg = await ctx.newPage();
  pg.on("dialog", (d) => d.accept().catch(() => {}));
  pg.on("pageerror", (e) => errs.push("PAGEERR " + e.message.slice(0, 150)));
  pg.on("response", (r) => { if (r.status() >= 500 && r.url().startsWith(B)) errs.push("HTTP " + r.status() + " " + r.request().method() + " " + r.url().replace(B, "")); });
  await pg.goto(B + "/dashboard"); await pg.waitForTimeout(3000);

  await step("E1", "Navigation shows only employee pages", async () => {
    const nav = (await pg.locator("aside, nav").first().innerText()).replace(/\s+/g, " ");
    const bad = ["Clients", "Invoices", "Proposals", "Settings", "Employees", "Mail", "Screenshot"].filter((w) => new RegExp("\\b" + w + "\\b").test(nav));
    return bad.length ? "!admin pages visible: " + bad.join(",") : true;
  });
  await step("E2", "New project and its sub task appear in the timer list", async () => {
    await pg.reload(); await pg.waitForTimeout(3000);
    const opts = await pg.locator("select").first().locator("option").allInnerTexts();
    return opts.some((o) => o.includes(TAG + " Project")) && opts.some((o) => o.includes(TAG + " Task")) ? true : "!options: " + opts.join(" | ").slice(0, 200);
  });
  await step("E3", "Start the timer on the sub task", async () => {
    const sel = pg.locator("select").first();
    const val = await sel.locator("option", { hasText: TAG + " Task" }).first().getAttribute("value");
    await sel.selectOption(val);
    await pg.getByRole("button", { name: "Start Timer" }).first().click(); await pg.waitForTimeout(1500);
    const c = pg.getByRole("button", { name: /Share|Allow|Continue|Start/ }).last(); if (await c.isVisible().catch(() => false)) { await c.click(); await pg.waitForTimeout(3000); }
    const t = await pg.locator("body").innerText();
    return t.includes("Stop") && t.includes(TAG + " Task") ? true : "!timer not running on the task";
  });
  await step("E4", "Timer keeps running across pages", async () => {
    await go("/projects"); await go("/time-sheet"); await go("/calendar");
    const t = await pg.locator("body").innerText();
    return /Stop|Tracking|\d{2}:\d{2}:\d{2}/.test(t) && (await call("emp", "GET", "/api/time")).b.activeTimer ? true : "!timer lost";
  });
  await step("E5", "Stop the timer: time saved on the sub task", async () => {
    await go("/dashboard"); await pg.waitForTimeout(3000);
    await pg.getByRole("button", { name: /Stop/ }).first().click(); await pg.waitForTimeout(1500);
    const confirm = pg.getByRole("button", { name: /Stop|Confirm|Yes/ }).last(); if (await confirm.isVisible().catch(() => false)) await confirm.click().catch(() => {});
    await pg.waitForTimeout(2500);
    const r = await call("emp", "GET", "/api/time?allDates=true&projectId=" + projectId);
    const e = (r.b.entries || [])[0];
    return e && !e.isRunning && e.subProjectId ? true : "!entry: " + JSON.stringify(e || {}).slice(0, 120);
  });
  await step("E6", "Add time manually on the sub task", async () => {
    await go("/time-sheet");
    await pg.getByRole("button", { name: /Add time manually/ }).click(); await pg.waitForTimeout(500);
    const form = pg.locator("form", { has: pg.getByRole("button", { name: /Add time entry/ }) });
    const sel = form.locator("select").first();
    await sel.selectOption(await sel.locator("option", { hasText: TAG + " Task" }).first().getAttribute("value"));
    const y = new Date(Date.now() - 864e5); const d = y.getFullYear() + "-" + String(y.getMonth() + 1).padStart(2, "0") + "-" + String(y.getDate()).padStart(2, "0");
    await form.locator("input[type=date]").fill(d);
    await form.locator("input[type=time]").fill("11:00");
    await form.getByRole("button", { name: /Add time entry/ }).click(); await pg.waitForTimeout(2500);
    const r = await call("emp", "GET", "/api/time?allDates=true&projectId=" + projectId);
    return (r.b.entries || []).length >= 2 ? true : "!entries: " + (r.b.entries || []).length;
  });
  await step("E7", "Overlapping manual time is refused with a message", async () => {
    const form = pg.locator("form", { has: pg.getByRole("button", { name: /Add time entry/ }) });
    if (!(await form.count())) { await pg.getByRole("button", { name: /Add time manually/ }).click(); await pg.waitForTimeout(500); }
    const f2 = pg.locator("form", { has: pg.getByRole("button", { name: /Add time entry/ }) });
    const sel = f2.locator("select").first();
    await sel.selectOption(await sel.locator("option", { hasText: TAG + " Task" }).first().getAttribute("value"));
    const y = new Date(Date.now() - 864e5); const d = y.getFullYear() + "-" + String(y.getMonth() + 1).padStart(2, "0") + "-" + String(y.getDate()).padStart(2, "0");
    await f2.locator("input[type=date]").fill(d); await f2.locator("input[type=time]").fill("11:30");
    await f2.getByRole("button", { name: /Add time entry/ }).click(); await pg.waitForTimeout(2000);
    return /overlap/i.test(await pg.locator("body").innerText()) ? true : "!no overlap message";
  });
  await step("E8", "Time Sheet shows time by project and sub task", async () => {
    await pg.getByRole("button", { name: "All Time" }).click().catch(() => {}); await pg.waitForTimeout(2000);
    const t = await pg.locator("body").innerText();
    return t.includes(TAG + " Project") && t.includes(TAG + " Task");
  });
  await step("E9", "Project chat: send a message, admin receives it", async () => {
    await go("/projects");
    await pg.getByTestId("project-chat-" + projectId).click(); await pg.waitForTimeout(3000);
    const box = pg.locator("textarea, input[placeholder*='essage']").last();
    await box.fill(TAG + " hello team"); await box.press("Enter"); await pg.waitForTimeout(2500);
    const conv = await call("admin", "GET", "/api/chat/conversations");
    const list = conv.b.conversations || conv.b || [];
    const c = list.find((x) => x.projectId === projectId);
    if (!c) return "!no project conversation for admin";
    const msgs = await call("admin", "GET", "/api/chat/messages?conversationId=" + c.id);
    return JSON.stringify(msgs.b).includes(TAG + " hello team") ? true : "!admin did not get the message";
  });
  await step("E10", "Employee cannot open admin pages by URL", async () => {
    await pg.keyboard.press("Escape");
    const bad = [];
    for (const p of ["/clients", "/invoices", "/proposals", "/settings", "/employees", "/mail", "/screenshot"]) { await pg.goto(B + p); await pg.waitForTimeout(1800); if (!pg.url().endsWith("/dashboard")) bad.push(p + "->" + pg.url().replace(B, "")); }
    return bad.length ? "!" + bad.join(", ") : true;
  });
  await step("E11", "Office Timings is view-only", async () => {
    await pg.goto(B + "/office-timings"); await pg.waitForTimeout(2500);
    return (await pg.getByRole("button", { name: /Save/ }).count()) === 0 && /View-Only/i.test(await pg.locator("body").innerText());
  });
  await step("E12", "Edit own profile", async () => {
    await pg.getByTitle(/Edit profile|Click to view & edit profile/).first().click(); await pg.waitForTimeout(600);
    await pg.getByRole("button", { name: "Edit Profile" }).first().click().catch(() => {}); await pg.waitForTimeout(600);
    await modal().getByPlaceholder(/Senior Frontend Engineer/).fill("QA Engineer");
    await modal().getByRole("button", { name: /Save Changes/ }).click(); await pg.waitForTimeout(2000);
    return /updated|saved/i.test(await pg.locator("body").innerText());
  });
  await step("E13", "Phone: menu opens and navigates", async () => {
    await pg.setViewportSize({ width: 375, height: 800 }); await pg.goto(B + "/dashboard"); await pg.waitForTimeout(2500);
    await pg.getByRole("button", { name: /Toggle Menu/ }).click(); await pg.waitForTimeout(500);
    await pg.getByRole("link", { name: /Time Sheet/ }).first().click(); await pg.waitForTimeout(2500);
    const okp = pg.url().includes("/time-sheet") && !(await pg.evaluate(() => document.documentElement.scrollWidth > innerWidth));
    await pg.setViewportSize({ width: 1366, height: 900 });
    return okp;
  });

  // Public client pages
  const pub = await b.newContext({ viewport: { width: 1300, height: 900 } }); const pp = await pub.newPage();
  pp.on("pageerror", (e) => errs.push("PAGEERR " + e.message.slice(0, 150)));
  await step("P1", "Client portal link opens without signing in and shows the project", async () => {
    if (!portalUrl) return "!no portal url returned";
    await pp.goto(B + portalUrl); await pp.waitForTimeout(3000);
    return (await pp.locator("body").innerText()).includes(TAG + " Project") ? true : "!portal text: " + (await pp.locator("body").innerText()).slice(0, 100);
  });
  await step("P2", "Client sends a chat message from the portal", async () => {
    const tabBtn = pp.getByRole("button", { name: /Chat|Messages/ }).first(); if (await tabBtn.count()) { await tabBtn.click(); await pp.waitForTimeout(800); }
    const box = pp.locator("textarea, input[placeholder*='essage']").last();
    await box.fill(TAG + " client question"); await box.press("Enter"); await pp.waitForTimeout(2500);
    const portalMsgs = await call("admin", "GET", "/api/chat/conversations");
    return JSON.stringify(portalMsgs.b).length > 0 && (await pp.locator("body").innerText()).includes(TAG + " client question") ? true : "!message not shown";
  });
  await step("P3", "A wrong portal link shows a not-found page", async () => {
    await pp.goto(B + "/portal/not-a-real-token-123"); await pp.waitForTimeout(2500);
    return /not found|invalid|expired|404/i.test(await pp.locator("body").innerText());
  });
  await step("P4", "Signed-out visitor is sent to sign-in", async () => {
    await pp.goto(B + "/dashboard"); await pp.waitForTimeout(3000);
    return pp.url().includes("/login");
  });

  await step("E14", "Sign out", async () => {
    await pg.goto(B + "/dashboard"); await pg.waitForTimeout(2500);
    await pg.getByTitle(/Account & Profile options/).first().click().catch(() => {}); await pg.waitForTimeout(400);
    await pg.getByRole("button", { name: /Sign Out/ }).first().click(); await pg.waitForTimeout(2500);
    return pg.url().includes("/login");
  });
  console.log("\nEMPLOYEE+PUBLIC " + results.filter((r) => r[1]).length + "/" + results.length + " passed");
  // cleanup
  await call("admin", "DELETE", `/api/projects/${projectId}`); await call("admin", "DELETE", `/api/clients/${clientId}`);
  await b.close();
})().catch((x) => { console.error("CRASH", x); process.exit(1); });
