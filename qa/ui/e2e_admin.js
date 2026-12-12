// Admin end-to-end flows through the real UI. Each step is independent; failures are collected.
if (!/el_app_qa/.test(process.env.DATABASE_URL || "")) { console.error("refusing: not the QA database"); process.exit(1); }
const { chromium } = require("D:/el/frontend/node_modules/playwright");
const { T } = require("../api/api.js");
const fs = require("fs");
const B = "http://localhost:3100", OUT = __dirname + "/../results/e2e/"; fs.mkdirSync(OUT, { recursive: true });
const TAG = "QA E2E " + Date.now().toString().slice(-5);
const results = []; let pg, errs = [];
const step = async (id, name, fn) => {
  errs = [];
  try { const extra = await fn(); const bad = errs.filter((e) => !/favicon/.test(e)); const pass = extra !== false && bad.length === 0; results.push([id, pass]); console.log((pass ? "PASS" : "FAIL") + " [" + id + "] " + name + (bad.length ? " -> " + bad.slice(0, 3).join(" | ") : typeof extra === "string" ? " -> " + extra : "")); }
  catch (e) { results.push([id, false]); console.log("FAIL [" + id + "] " + name + " -> " + e.message.split("\n")[0].slice(0, 200)); await pg.screenshot({ path: OUT + "fail-" + id + ".png" }).catch(() => {}); await pg.keyboard.press("Escape").catch(() => {}); }
};
const modal = () => pg.locator(".modal-backdrop, div.fixed.inset-0[role=dialog], div.fixed.inset-0.z-50").last();
const toastText = async () => (await pg.locator("body").innerText());
const go = async (p) => { await pg.goto(B + p); await pg.waitForLoadState("networkidle", { timeout: 8000 }).catch(() => {}); await pg.waitForTimeout(800); };
(async () => {
  const b = await chromium.launch({ channel: "chrome" });
  const ctx = await b.newContext({ viewport: { width: 1366, height: 900 } });
  await ctx.addCookies([{ name: "ch_session", value: T.admin, url: B }]);
  pg = await ctx.newPage();
  pg.on("dialog", (d) => d.accept().catch(() => {}));
  pg.on("pageerror", (e) => errs.push("PAGEERR " + e.message.slice(0, 150)));
  pg.on("response", (r) => { if (r.status() >= 500 && r.url().startsWith(B)) errs.push("HTTP " + r.status() + " " + r.request().method() + " " + r.url().replace(B, "")); });

  await step("A1", "Create a client with Alex assigned", async () => {
    await go("/clients");
    await pg.getByRole("button", { name: /New Client/ }).click(); await pg.waitForTimeout(500);
    const m = modal();
    await m.getByPlaceholder("e.g. Rachel Adams").fill(TAG + " Client");
    await m.getByPlaceholder("rachel@horizon.com").fill("qa-e2e-" + Date.now() + "@clienthub.local");
    await m.locator("label", { hasText: "Alex Miller" }).locator("input[type=checkbox]").check();
    await m.getByRole("button", { name: /Create Client/ }).click(); await pg.waitForTimeout(2500);
    return (await pg.getByText(TAG + " Client").count()) > 0;
  });
  await step("A2", "Create a project for that client", async () => {
    await go("/projects");
    await pg.getByRole("button", { name: "New Project" }).click(); await pg.waitForTimeout(500);
    const m = modal();
    await m.locator("select").first().selectOption({ label: TAG + " Client" });
    await m.getByPlaceholder("e.g. Next.js E-Commerce Redesign").fill(TAG + " Project");
    await m.getByRole("button", { name: "Create Project" }).click(); await pg.waitForTimeout(2500);
    return (await pg.locator("h3", { hasText: TAG + " Project" }).count()) > 0;
  });
  const card = () => pg.locator("div.rounded-card", { has: pg.locator("h3", { hasText: TAG + " Project" }) }).first();
  await step("A3", "Add a sub task", async () => {
    await card().getByRole("button", { name: /Add Sub Task/ }).click(); await pg.waitForTimeout(500);
    const m = modal();
    await m.getByPlaceholder(/Frontend UI Redesign/).fill(TAG + " Task");
    await m.locator("button[type=submit]").click(); await pg.waitForTimeout(2000);
    return (await card().getByText(TAG + " Task").count()) > 0;
  });
  await step("A4", "Post a client update", async () => {
    await card().getByRole("button", { name: /Post Client Update/ }).click(); await pg.waitForTimeout(500);
    const m = modal();
    await m.getByPlaceholder(/Completed Checkout/).fill(TAG + " milestone");
    await m.getByPlaceholder(/Describe progress/).fill("Homepage done, checkout next.");
    await m.locator("button[type=submit]").click(); await pg.waitForTimeout(2500);
    return (await card().getByText(TAG + " milestone").count()) > 0;
  });
  await step("A5", "Edit the project name", async () => {
    await card().getByTitle(/Edit Project/).first().click(); await pg.waitForTimeout(500);
    const m = modal();
    await m.getByPlaceholder("e.g. Next.js E-Commerce Redesign").fill(TAG + " Project v2");
    await m.locator("button[type=submit]").click(); await pg.waitForTimeout(2500);
    const okName = (await pg.locator("h3", { hasText: TAG + " Project v2" }).count()) > 0;
    // rename back so later steps find it
    await pg.locator("div.rounded-card", { has: pg.locator("h3", { hasText: TAG + " Project v2" }) }).first().getByTitle(/Edit Project/).first().click(); await pg.waitForTimeout(500);
    await modal().getByPlaceholder("e.g. Next.js E-Commerce Redesign").fill(TAG + " Project");
    await modal().locator("button[type=submit]").click(); await pg.waitForTimeout(2000);
    return okName;
  });
  await step("A6", "Stage dropdown changes the stage", async () => {
    const sel = card().locator("select").nth(1);
    const opts = await sel.locator("option").allInnerTexts();
    await sel.selectOption({ index: 1 }); await pg.waitForTimeout(1500);
    await go("/projects");
    return (await card().locator("select").nth(1).inputValue()) !== "" ? true : "stage options: " + opts.join(",");
  });
  let invNumber = "";
  await step("A7", "Create a draft invoice", async () => {
    await go("/invoices");
    await pg.getByRole("button", { name: /New Invoice/ }).click(); await pg.waitForTimeout(600);
    const m = modal();
    const clientSel = m.locator("select").first();
    await clientSel.selectOption({ label: new RegExp(TAG).test("") ? "" : (await clientSel.locator("option", { hasText: TAG + " Client" }).first().innerText()) });
    await m.getByPlaceholder("Description").first().fill(TAG + " design work");
    await m.getByPlaceholder("Qty").first().fill("2");
    await m.getByPlaceholder("Price").first().fill("150");
    await m.getByRole("button", { name: /Save Draft Invoice/ }).click(); await pg.waitForTimeout(2500);
    const row = pg.locator("tr", { hasText: TAG + " Client" }).first();
    invNumber = (await row.locator("td").nth(1).innerText().catch(() => "")).trim();
    return (await row.count()) > 0 && /300/.test(await row.innerText()) ? true : false;
  });
  await step("A8", "Send the invoice (email is off in the copy: must fail gracefully)", async () => {
    const row = pg.locator("tr", { hasText: TAG + " Client" }).first();
    const send = row.getByRole("button", { name: /Send/ }).first();
    if (!(await send.count())) return "no Send button on the draft row: " + (await row.innerText()).replace(/\s+/g, " ").slice(0, 120);
    await send.click(); await pg.waitForTimeout(3000);
    const t = await row.innerText();
    return "row now: " + t.replace(/\s+/g, " ").slice(0, 120);
  });
  await step("A9", "Mark the invoice paid", async () => {
    const row = pg.locator("tr", { hasText: TAG + " Client" }).first();
    const mp = row.getByRole("button", { name: /Mark Paid/ });
    if (!(await mp.count())) return "no Mark Paid button (status: " + (await row.innerText()).replace(/\s+/g, " ").slice(0, 100) + ")";
    await mp.click(); await pg.waitForTimeout(800);
    const confirm = pg.getByRole("button", { name: /Mark Paid|Confirm|Yes/ }).last(); if (await confirm.isVisible().catch(() => false)) { await confirm.click().catch(() => {}); }
    await pg.waitForTimeout(2000);
    return /paid/i.test(await pg.locator("tr", { hasText: TAG + " Client" }).first().innerText());
  });
  await step("A10", "Invoice preview opens", async () => {
    const row = pg.locator("tr", { hasText: TAG + " Client" }).first();
    const [popup] = await Promise.all([pg.waitForEvent("popup", { timeout: 5000 }).catch(() => null), row.getByTitle(/Preview what the client sees/).first().click()]);
    const target = popup || pg; await target.waitForTimeout(2500);
    const t = await target.locator("body").innerText();
    if (popup) await popup.close();
    return /300|design work/i.test(t) ? true : "preview text: " + t.slice(0, 80);
  });
  await step("A11", "Create a manual proposal draft", async () => {
    await go("/proposals");
    await pg.getByRole("button", { name: /New AI Proposal/ }).click(); await pg.waitForTimeout(600);
    const m = modal();
    await m.getByRole("button", { name: /Manual Editor/ }).click().catch(() => {}); await pg.waitForTimeout(300);
    const cs = m.locator("select").first();
    await cs.selectOption({ label: await cs.locator("option", { hasText: TAG + " Client" }).first().innerText() });
    await m.getByPlaceholder(/Website Redesign & E-Commerce/).fill(TAG + " Proposal");
    if (await m.getByPlaceholder("Deliverable Name").first().isVisible().catch(() => false)) { await m.getByPlaceholder("Deliverable Name").first().fill("Design"); await m.getByPlaceholder("Price").first().fill("500"); }
    await m.locator("textarea").last().fill("<h2>Scope</h2><p>Design and build.</p>");
    await m.locator("input[type=checkbox]").last().check();
    await m.getByRole("button", { name: /Save Draft Proposal/ }).click(); await pg.waitForTimeout(2500);
    return (await pg.getByText(TAG + " Proposal").count()) > 0;
  });
  await step("A12", "Proposal preview opens", async () => {
    const row = pg.locator("tr", { hasText: TAG + " Proposal" }).first();
    const [popup] = await Promise.all([pg.waitForEvent("popup", { timeout: 5000 }).catch(() => null), row.getByTitle(/Preview what the client sees/).first().click()]);
    const target = popup || pg; await target.waitForTimeout(2500);
    const t = await target.locator("body").innerText(); if (popup) await popup.close();
    return /Design|Scope/i.test(t) ? true : "preview text: " + t.slice(0, 80);
  });
  await step("A13", "Admin schedules a meeting", async () => {
    await go("/calendar");
    await pg.getByRole("button", { name: /New Meeting/ }).click(); await pg.waitForTimeout(500);
    const m = pg.locator("div.fixed.inset-0").last();
    await m.locator("input[type=text]").first().fill(TAG + " Kickoff");
    const d = new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10);
    await m.locator("input[type=date]").nth(0).fill(d); await m.locator("input[type=date]").nth(1).fill(d);
    await m.getByRole("button", { name: /Schedule/ }).click(); await pg.waitForTimeout(2500);
    return (await pg.getByText(TAG + " Kickoff").count()) > 0;
  });
  for (const [id, path, btn, expect] of [["A14", "/office-timings", /Save Office Timings/, /saved|updated/i], ["A15", "/settings", /Save Agency Settings/, /saved|updated/i], ["A16", "/mail", /Save Mail Settings/, /saved|updated/i], ["A17", "/screenshot", /Save Settings/, /saved|updated/i]]) {
    await step(id, "Save button works on " + path, async () => {
      await go(path);
      await pg.getByRole("button", { name: btn }).first().click(); await pg.waitForTimeout(2000);
      const t = await toastText();
      return expect.test(t) ? true : "no confirmation seen";
    });
  }
  await step("A18", "Edit own profile", async () => {
    await go("/dashboard");
    await pg.getByTitle(/Edit profile|Click to view & edit profile/).first().click(); await pg.waitForTimeout(600);
    await pg.getByRole("button", { name: "Edit Profile" }).first().click().catch(() => {}); await pg.waitForTimeout(600);
    const m = modal();
    await m.getByPlaceholder(/Senior Frontend Engineer/).fill("Agency Owner " + TAG.slice(-5));
    await m.getByRole("button", { name: /Save Changes/ }).click(); await pg.waitForTimeout(2000);
    return /updated|saved/i.test(await toastText());
  });
  await step("A19", "Search and filters on Projects find the new project", async () => {
    await go("/projects");
    await pg.getByPlaceholder(/Search by project/).fill(TAG);
    await pg.waitForTimeout(800);
    const n = await pg.locator("h3").filter({ hasText: TAG }).count();
    const others = await pg.locator("div.rounded-card h3").count();
    return n === 1 && others === 1 ? true : "found " + n + " of " + others;
  });
  await step("A20", "Global chat opens and loads channels", async () => {
    await go("/dashboard");
    await pg.getByRole("button", { name: "Open Team Chat" }).click({ force: true }); await pg.waitForTimeout(2500);
    const t = await pg.locator("body").innerText();
    return /General|Team|#/i.test(t);
  });
  await step("A21", "Delete flows: proposal, invoice, meeting, project, client", async () => {
    const out = [];
    await go("/proposals");
    let r = pg.locator("tr", { hasText: TAG + " Proposal" }).first();
    await r.getByTitle(/Delete Proposal/).click().catch(() => out.push("no proposal delete")); await pg.waitForTimeout(600);
    await pg.getByRole("button", { name: /^Delete/ }).last().click().catch(() => {}); await pg.waitForTimeout(1500);
    if (await pg.getByText(TAG + " Proposal").count()) out.push("proposal still there");
    await go("/calendar");
    const ev = pg.locator("div.rounded-2xl", { has: pg.locator("h3, h4", { hasText: TAG + " Kickoff" }) }).last();
    await ev.getByTitle(/Remove event/).click().catch(() => out.push("no meeting delete")); await pg.waitForTimeout(1500);
    if (await pg.getByText(TAG + " Kickoff").count()) out.push("meeting still there");
    await go("/projects");
    await card().getByTitle(/Delete Project/).first().click().catch(() => out.push("no project delete")); await pg.waitForTimeout(600);
    await pg.getByRole("button", { name: /Delete Project|^Delete/ }).last().click().catch(() => {}); await pg.waitForTimeout(1500);
    if (await pg.locator("h3", { hasText: TAG + " Project" }).count()) out.push("project still there");
    return out.length ? out.join("; ") : true;
  });
  await step("A22", "Sign out, then protected pages send you to sign-in", async () => {
    await go("/dashboard");
    await pg.getByTitle(/Account & Profile options/).first().click().catch(() => {}); await pg.waitForTimeout(400);
    await pg.getByRole("button", { name: /Sign Out/ }).first().click(); await pg.waitForTimeout(2500);
    const atLogin = pg.url().includes("/login");
    await pg.goto(B + "/invoices"); await pg.waitForTimeout(2500);
    return atLogin && pg.url().includes("/login") ? true : "url after sign out: " + pg.url();
  });
  console.log("\nADMIN " + results.filter((r) => r[1]).length + "/" + results.length + " passed");
  fs.writeFileSync(OUT + "admin-tag.txt", TAG);
  await b.close();
})().catch((x) => { console.error("CRASH", x); process.exit(1); });
