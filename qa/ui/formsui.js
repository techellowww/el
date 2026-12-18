// Forms through the real pages: client, project and employee forms with empty, invalid, duplicate, Unicode and HTML
// input, a double click on Save, and the saved values after a refresh.
if (!/el_app_qa/.test(process.env.DATABASE_URL || "")) { console.error("refusing: not the QA database"); process.exit(1); }
const pw = require("D:/el/frontend/node_modules/playwright");
const { T, p } = require("../api/lib.js");
const fs = require("fs");
const FF = process.env.QA_BROWSER === "firefox";
const B = "http://localhost:3100", OUT = __dirname + "/../results/forms/", TAG = "[QA] form";
fs.mkdirSync(OUT, { recursive: true });
const results = [];
let pg;
const check = async (id, name, ok, info) => {
  results.push(!!ok);
  console.log((ok ? "PASS" : "FAIL") + ` [${id}] ${name}` + (ok ? "" : " -> " + JSON.stringify(info ?? null).slice(0, 400)));
  if (!ok) await pg.screenshot({ path: OUT + id + ".png" }).catch(() => {});
};
// The test tool cannot type emoji or Chinese into Firefox, and a trailing accent is lost when it moves to the next
// field with Ctrl+A (not reproducible by hand), so Firefox gets accented letters followed by plain ones
const UNI = FF ? "Café Ünïcødé ok" : "Café 東京 🚀", HTML = "<b>bold</b><img src=x onerror=alert(1)>";

(async () => {
  const clean = async () => {
    const cl = await p.client.findMany({ where: { OR: [{ name: { contains: TAG } }, { email: { startsWith: "qa-form" } }] }, select: { id: true } });
    await p.project.deleteMany({ where: { OR: [{ name: { contains: TAG } }, { clientId: { in: cl.map((c) => c.id) } }] } });
    await p.clientAssignment.deleteMany({ where: { clientId: { in: cl.map((c) => c.id) } } });
    await p.client.deleteMany({ where: { id: { in: cl.map((c) => c.id) } } });
    await p.user.deleteMany({ where: { email: { startsWith: "qa-form" } } });
  };
  await clean();
  const b = await (FF ? pw.firefox.launch({ channel: "moz-firefox" }) : pw.chromium.launch({ channel: "chrome" }));
  const c = await b.newContext({ viewport: { width: 1366, height: 900 } });
  await c.addCookies([{ name: "ch_session", value: T.admin, url: B }]);
  pg = await c.newPage(); pg.setDefaultTimeout(8000);
  const errs = []; pg.on("pageerror", (e) => errs.push(e.message)); pg.on("dialog", (d) => d.accept());
  const modal = () => pg.locator("div.fixed.inset-0.z-50, .modal-backdrop").last();
  const go = async (x) => { await pg.goto(B + x); await pg.waitForTimeout(2500); };
  const type = async (loc, v) => { await loc.click(); await pg.keyboard.press("Control+A"); await pg.keyboard.press("Delete"); if (v) await pg.keyboard.type(v); await pg.waitForTimeout(FF ? 250 : 0); };
  try {
    // ---------- Clients
    await go("/clients");
    const openClient = async () => { await pg.getByRole("button", { name: /New Client|Add Client/ }).first().click(); await pg.waitForTimeout(500); return modal(); };
    let m = await openClient();
    const save = () => m.getByRole("button", { name: /Create Client|Save/ }).last();
    await save().click(); await pg.waitForTimeout(500);
    await check("FU1", "Client: empty form is not sent (browser asks for the name)", (await m.locator("input:invalid").count()) > 0 && (await p.client.count({ where: { name: { contains: TAG } } })) === 0);
    await type(m.getByPlaceholder("e.g. Rachel Adams"), TAG + " " + UNI);
    await type(m.getByPlaceholder("rachel@horizon.com"), "qa-form-a@clienthub.local");
    const phone = m.locator("input[type=tel]").first(); await type(phone, "abc");
    await save().click(); await pg.waitForTimeout(2000);
    await check("FU2", "Client: an invalid phone shows a message and nothing is saved", /phone/i.test(await m.innerText()) && (await p.client.count({ where: { email: "qa-form-a@clienthub.local" } })) === 0, (await m.innerText()).slice(0, 300));
    await type(phone, "+91 98765 43210");
    await save().dblclick(); await pg.waitForTimeout(3500);
    await check("FU3", "Client: a double click on Create makes one client", (await p.client.count({ where: { email: "qa-form-a@clienthub.local" } })) === 1);
    await go("/clients");
    const saved = (await p.client.findFirst({ where: { email: "qa-form-a@clienthub.local" } }))?.name;
    await check("FU4", "Client: Unicode name saved and shown as typed after a refresh", saved === TAG + " " + UNI && (await pg.locator("main").innerText()).includes(UNI), { saved, want: TAG + " " + UNI });
    m = await openClient();
    await type(m.getByPlaceholder("e.g. Rachel Adams"), TAG + " dup"); await type(m.getByPlaceholder("rachel@horizon.com"), "QA-FORM-A@clienthub.local");
    await save().click(); await pg.waitForTimeout(2000);
    await check("FU5", "Client: the same email again shows a message and nothing is saved", /already exists/i.test(await m.innerText()) && (await p.client.count({ where: { name: TAG + " dup" } })) === 0, (await m.innerText()).slice(0, 300));
    await type(m.getByPlaceholder("e.g. Rachel Adams"), TAG + " " + HTML); await type(m.getByPlaceholder("rachel@horizon.com"), "qa-form-html@clienthub.local");
    await save().click(); await pg.waitForTimeout(2500); await go("/clients");
    const htmlShown = await pg.getByText(HTML, { exact: false }).count(), imgs = await pg.locator("main img[src='x']").count();
    await check("FU6", "Client: HTML in a name is shown as text, never run", htmlShown > 0 && imgs === 0 && errs.length === 0, { htmlShown, imgs });

    // ---------- Projects
    await go("/projects");
    await pg.getByRole("button", { name: "New Project" }).click(); await pg.waitForTimeout(500); m = modal();
    const cl = await p.client.findFirst({ where: { email: "qa-form-a@clienthub.local" } });
    await m.locator("select").first().selectOption(cl.id);
    const pname = m.locator("input[type=text]").first(); await type(pname, "   ");
    await m.getByRole("button", { name: /Create Project|Save/ }).last().click(); await pg.waitForTimeout(1500);
    await check("FU7", "Project: a name of spaces only is refused with a message", (await p.project.count({ where: { clientId: cl.id } })) === 0 && /name|required/i.test(await m.innerText()), (await m.innerText()).slice(0, 200));
    await type(pname, TAG + " project " + UNI);
    await m.getByRole("button", { name: /Create Project|Save/ }).last().dblclick(); await pg.waitForTimeout(3500);
    await check("FU8", "Project: a double click on Create makes one project", (await p.project.count({ where: { clientId: cl.id } })) === 1);

    // ---------- Employees
    await go("/employees");
    await pg.getByRole("button", { name: /Add Employee|New Employee|Add Team/i }).first().click(); await pg.waitForTimeout(500); m = modal();
    const inputs = m.locator("input:not([type=checkbox])");
    await type(inputs.nth(0), TAG + " person"); await type(m.locator("input[type=email]"), "qa-form-emp@clienthub.local"); await type(m.locator("input[type=password]"), "123456");
    await m.getByRole("button", { name: /Create|Add|Save/ }).last().click(); await pg.waitForTimeout(2000);
    await check("FU9", "Employee: a weak password shows the rule and nothing is saved", /8 characters/i.test(await m.innerText()) && (await p.user.count({ where: { email: "qa-form-emp@clienthub.local" } })) === 0, (await m.innerText()).slice(0, 300));
    await type(m.locator("input[type=password]"), "Strong-Form-2026");
    await m.getByRole("button", { name: /Create|Add|Save/ }).last().dblclick(); await pg.waitForTimeout(3500);
    await check("FU10", "Employee: a double click on Create makes one employee", (await p.user.count({ where: { email: "qa-form-emp@clienthub.local" } })) === 1);
    await check("FU11", "No page errors", errs.length === 0, errs);
  } finally {
    await clean(); await b.close(); await p.$disconnect();
    console.log(`FORMS UI ${results.filter(Boolean).length}/${results.length} passed`);
  }
})().catch((e) => { console.log("CRASH", e.message); process.exit(1); });
