// New Project -> "+ Add new client" -> create the client -> "Continue to New Project" -> the new client is picked
// -> create the project. Also Cancel/"Back to New Project". Records are marked "[QA-addclient]" and removed at the end.
if (!/el_app_qa/.test(process.env.DATABASE_URL || "")) { console.error("refusing: not the QA database"); process.exit(1); }
const { chromium } = require("D:/el/frontend/node_modules/playwright");
const { T, p } = require("../api/lib.js");
const fs = require("fs");
const B = "http://localhost:3100", OUT = __dirname + "/../results/addclientui/"; fs.mkdirSync(OUT, { recursive: true });
const TAG = "[QA-addclient]";
const results = []; let pg;
const step = async (id, name, fn) => {
  try { const r = await fn(); const ok = r === true; results.push(ok); console.log((ok ? "PASS" : "FAIL") + ` [${id}] ${name}` + (ok ? "" : " -> " + JSON.stringify(r).slice(0, 300))); }
  catch (e) { results.push(false); console.log(`FAIL [${id}] ${name} -> ${e.message.split("\n")[0].slice(0, 200)}`); }
  await pg?.screenshot({ path: OUT + id + ".png" }).catch(() => {});
};
const cleanup = async () => {
  const clients = await p.client.findMany({ where: { name: { contains: TAG } }, select: { id: true } });
  const ids = clients.map((c) => c.id);
  if (ids.length) {
    await p.project.deleteMany({ where: { clientId: { in: ids } } }).catch(() => {});
    await p.client.deleteMany({ where: { id: { in: ids } } }).catch(() => {});
  }
};
const openNewProject = async () => {
  await pg.goto(B + "/projects"); await pg.waitForLoadState("networkidle").catch(() => {});
  await pg.getByRole("button", { name: "New Project" }).click();
  await pg.locator("form select").first().waitFor();
};

(async () => {
  await cleanup();
  const b = await chromium.launch({ channel: "chrome" });
  const ctx = await b.newContext({ viewport: { width: 1366, height: 900 } });
  await ctx.addCookies([{ name: "ch_session", value: T.admin, url: B }]);
  pg = await ctx.newPage();
  const errs = []; pg.on("pageerror", (e) => errs.push(e.message));

  await openNewProject();
  await step("AC1", "Client picker ends with '+ Add new client' and shows the 'Client not listed?' link", async () => {
    const opts = await pg.locator("form select").first().locator("option").allInnerTexts();
    return opts[opts.length - 1].trim() === "+ Add new client" && (await pg.getByText("Client not listed? Add a new client").isVisible()) ? true : opts.slice(-2);
  });

  await step("AC2", "Choosing it opens Clients with the New Client form already open", async () => {
    await pg.locator("form select").first().selectOption({ label: "+ Add new client" });
    await pg.waitForURL(B + "/clients", { timeout: 30000 });
    await pg.getByText("Create Client & Generate Portal").waitFor({ timeout: 30000 });
    return (await pg.getByRole("button", { name: "Back to New Project" }).isVisible()) ? true : "no Back button";
  });

  await step("AC3", "'Back to New Project' returns to the open New Project form without creating anything", async () => {
    const before = await p.client.count();
    await pg.getByRole("button", { name: "Back to New Project" }).click();
    await pg.waitForURL(B + "/projects", { timeout: 30000 });
    await pg.locator("form select").first().waitFor({ timeout: 30000 });
    return (await p.client.count()) === before ? true : "a client was created";
  });

  // The link under the field, then create a real client
  const name = `${TAG} Northwind ${Date.now() % 100000}`;
  await step("AC4", "The link opens the form; saving creates the client and offers 'Continue to New Project'", async () => {
    await pg.getByText("Client not listed? Add a new client").click();
    await pg.waitForURL(B + "/clients", { timeout: 30000 });
    const form = pg.locator("form").filter({ hasText: "Create Client & Generate Portal" });
    await form.waitFor({ timeout: 30000 });
    const inputs = form.locator("input:not([type=checkbox])");
    await inputs.nth(0).fill(name);
    await inputs.nth(1).fill("Northwind QA Ltd");
    const email = form.locator("input[type=email]");
    if (await email.count()) await email.first().fill(`qa-addclient-${Date.now()}@example.test`);
    await pg.getByRole("button", { name: "Create Client & Generate Portal" }).click();
    await pg.getByText("Client Created Successfully!").waitFor({ timeout: 30000 });
    const saved = await p.client.findFirst({ where: { name } });
    return saved && (await pg.getByRole("button", { name: "Continue to New Project" }).isVisible()) ? true : { saved: !!saved };
  });

  await step("AC5", "'Continue to New Project' reopens the form with the new client already picked", async () => {
    await pg.getByRole("button", { name: "Continue to New Project" }).click();
    await pg.waitForURL(B + "/projects", { timeout: 30000 });
    const sel = pg.locator("form select").first(); await sel.waitFor({ timeout: 30000 });
    await pg.waitForTimeout(1500);
    const saved = await p.client.findFirst({ where: { name } });
    return (await sel.inputValue()) === saved.id ? true : { got: await sel.inputValue(), want: saved.id };
  });

  await step("AC6", "The project is created for the new client", async () => {
    const form = pg.locator("form").filter({ hasText: "Project Title" });
    await form.getByPlaceholder("e.g. Next.js E-Commerce Redesign").fill(`${TAG} Website`);
    await pg.getByRole("button", { name: "Create Project" }).click();
    await pg.waitForTimeout(3000);
    const saved = await p.client.findFirst({ where: { name }, include: { projects: true } });
    return saved.projects.some((x) => x.name === `${TAG} Website`) ? true : saved.projects.map((x) => x.name);
  });

  await step("AC7", "Opening Clients normally does not open the form; no page errors", async () => {
    await pg.goto(B + "/clients"); await pg.waitForLoadState("networkidle").catch(() => {});
    return (await pg.getByText("Create Client & Generate Portal").count()) === 0 && errs.length === 0 ? true : errs;
  });

  await cleanup();
  await b.close();
  console.log(`ADD CLIENT ${results.filter(Boolean).length}/${results.length} passed`);
  await p.$disconnect();
})().catch(async (e) => { console.log("CRASH", e.message); await cleanup(); process.exit(1); });
