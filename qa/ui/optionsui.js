// Every button and option of the Invoices and Proposals pages: create, read, edit, delete, send, pay, void, links,
// search, filters, selection, bulk delete, paging, validation, every editor tool, client signing and declining.
if (!/el_app_qa/.test(process.env.DATABASE_URL || "")) { console.error("refusing: not the QA database"); process.exit(1); }
const pw = require("D:/el/frontend/node_modules/playwright");
const FF = process.env.QA_BROWSER === "firefox"; // the installed Firefox, with a temporary profile
// Playwright's fill() adds to a field in the installed Firefox instead of replacing its text: type like a person
const typeInto = async (pg, loc, v) => { if (!FF || (await loc.getAttribute("type")) === "date") return loc.fill(v); await loc.click(); await pg.keyboard.press("Control+A"); await pg.keyboard.press("Delete"); if (v) await pg.keyboard.type(v); };
const { T, p } = require("../api/lib.js");
const fs = require("fs");
const B = "http://localhost:3100", OUT = __dirname + "/../results/options/";
fs.mkdirSync(OUT, { recursive: true });
const TAG = "QAOPT", C1 = "client-bright-bakery";
let pass = 0, fail = 0, pg;
const step = async (id, name, fn) => {
  let info;
  try { info = await fn(); } catch (e) { info = e.message.split("\n").slice(0, 2).join(" "); }
  const ok = info === true;
  ok ? pass++ : fail++;
  console.log((ok ? "PASS" : "FAIL") + ` [${id}] ${name}` + (ok ? "" : " -> " + JSON.stringify(info ?? null).slice(0, 600)));
  if (!ok) await pg.screenshot({ path: OUT + id + ".png" }).catch(() => {});
};
const iso = (n) => { const d = new Date(Date.now() + n * 864e5); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

(async () => {
  const b = await (FF ? pw.firefox.launch({ channel: "moz-firefox" }) : pw.chromium.launch({ channel: "chrome" }));
  const c = await b.newContext({ viewport: { width: 1440, height: 1000 } });
  await c.addCookies([{ name: "ch_session", value: T.admin, url: B }]);
  await c.addInitScript(() => Object.defineProperty(navigator, "clipboard", { value: { writeText: async (t) => { window.__copied = t; } } }));
  pg = await c.newPage();
  pg.setDefaultTimeout(8000);
  const errs = [];
  pg.on("pageerror", (e) => errs.push(e.message));
  pg.on("response", (r) => { if (r.status() >= 500) errs.push(r.status() + " " + r.url()); });
  let answer = true, promptText = "", dialogs = [];
  pg.on("dialog", (d) => { dialogs.push(d.message()); return answer ? d.accept(d.type() === "prompt" ? promptText : undefined) : d.dismiss(); });
  const wait = (ms = 1800) => pg.waitForTimeout(ms);
  const modal = () => pg.locator("div.fixed.inset-0.z-50").last();
  const open = () => pg.locator("div.fixed.inset-0.z-50").count();
  const rows = () => pg.locator("tbody tr");
  const row = (t) => rows().filter({ hasText: t }).first();
  const go = async (x) => { await pg.goto(B + x); await wait(2500); };
  const trash = (m) => m.locator("form button.hover\\:text-red-500");
  const clip = () => pg.evaluate(() => window.__copied);
  const visit = async () => (await b.newContext()).newPage();

  const accountId = (await p.client.findUnique({ where: { id: C1 } })).accountId;
  const client = await p.client.create({ data: { accountId, name: TAG + " Client", email: "qaopt@clienthub.local" } });
  const proj = await p.project.create({ data: { accountId, clientId: client.id, name: TAG + " Project", hourlyRateCents: 9550 } });
  const invs = () => p.invoice.findMany({ where: { clientId: client.id }, include: { items: true, payments: true }, orderBy: { createdAt: "asc" } });
  const last = async () => (await invs()).at(-1);

  // ================= INVOICES =================
  await go("/invoices");
  const newInv = async () => { await pg.getByRole("button", { name: /New Invoice/ }).click(); await wait(400); return modal(); };
  const save = (m) => m.getByRole("button", { name: /Save Draft Invoice|Save Changes/ }).click();
  const editInv = async (t) => { await row(t).getByTitle("Edit draft invoice").click(); await wait(500); return modal(); };
  let m;
  await step("I1", "Without a client the form is not saved", async () => { m = await newInv(); await save(m); await wait(600); return (await invs()).length === 0 && (await open()) === 1; });
  await step("I2", "Empty description, zero, negative, blank or 3-decimal quantity, and negative or blank price are refused", async () => {
    await m.locator("select").nth(0).selectOption(client.id);
    const q = m.getByPlaceholder("Qty").first(), pr = m.getByPlaceholder("Price").first(), d = m.getByPlaceholder("Description").first(), bad = [];
    for (const [f, v, good] of [[d, "", "x"], [q, "0", "1"], [q, "-1", "1"], [q, "0.275", "1"], [q, "", "1"], [pr, "-5", "10"], [pr, "", "10"]]) {
      await typeInto(pg, f, v);
      if (await f.evaluate((e) => e.checkValidity())) bad.push("accepted " + v);
      await save(m); await wait(300);
      if ((await invs()).length) bad.push("saved " + v);
      await typeInto(pg, f, good);
    }
    return bad.length ? bad : true;
  });
  await step("I3", "Changing the client clears the project and its list", async () => {
    await m.locator("select").nth(1).selectOption(proj.id);
    await m.locator("select").nth(0).selectOption(C1);
    const value = await m.locator("select").nth(1).inputValue(), mine = await m.locator(`option[value="${proj.id}"]`).count();
    return (value === "" && mine === 0) || { value, mine };
  });
  await step("I4", "Add and remove lines; the subtotal follows", async () => {
    await m.locator("select").nth(0).selectOption(client.id); await m.locator("select").nth(1).selectOption(proj.id);
    await typeInto(pg, m.getByPlaceholder("Description").first(), TAG + " design"); await typeInto(pg, m.getByPlaceholder("Qty").first(), "1.25"); await typeInto(pg, m.getByPlaceholder("Price").first(), "99.99");
    for (const [d, q, r] of [["hosting", "2", "10"], ["extra", "1", "7"]]) {
      await m.getByText("+ Add Item").click();
      await typeInto(pg, m.getByPlaceholder("Description").last(), d); await typeInto(pg, m.getByPlaceholder("Qty").last(), q); await typeInto(pg, m.getByPlaceholder("Price").last(), r);
    }
    const three = await m.getByText(/Subtotal/).innerText();
    await trash(m).last().click();
    const two = await m.getByText(/Subtotal/).innerText();
    return (three.includes("151.99") && two.includes("144.99") && (await m.getByPlaceholder("Qty").count()) === 2) || { three, two };
  });
  await step("I5", "Create with a due date and notes", async () => {
    await m.getByTestId("invoice-due-date").fill(iso(10)); await typeInto(pg, m.getByPlaceholder(/Net 15/), "Net 10 terms");
    await save(m); await wait();
    const i = await last();
    return ((await open()) === 0 && i?.totalCents === 14499 && i.notes === "Net 10 terms" && i.dueDate.toISOString().startsWith(iso(10)) && i.projectId === proj.id && i.status === "DRAFT") || i;
  });
  await step("I6", "Cancel, the X and a click outside close the form without saving", async () => {
    const left = [];
    for (const how of ["cancel", "x", "outside"]) {
      m = await newInv(); await typeInto(pg, m.getByPlaceholder("Description").first(), "nope");
      if (how === "cancel") await m.getByRole("button", { name: "Cancel" }).click();
      else if (how === "x") await m.locator("button.text-slate-400").first().click();
      else await pg.mouse.click(5, 500);
      await wait(400); left.push(await open());
    }
    return (left.every((x) => x === 0) && (await invs()).length === 1) || left;
  });
  await step("I7", "After closing an edit, New Invoice starts empty", async () => {
    m = await editInv(TAG); await m.getByRole("button", { name: "Cancel" }).click(); m = await newInv();
    const ok = (await m.getByRole("heading", { name: "Create New Invoice" }).count()) === 1 && (await m.locator("select").first().inputValue()) === "" && (await m.getByPlaceholder(/Net 15/).inputValue()) === "";
    await m.getByRole("button", { name: "Cancel" }).click();
    return ok;
  });
  await step("I8", "Edit every field of a draft", async () => {
    m = await editInv(TAG);
    const loaded = [await m.getByTestId("invoice-due-date").inputValue(), await m.getByPlaceholder(/Net 15/).inputValue(), await m.getByPlaceholder("Price").first().inputValue()];
    await m.locator("select").nth(1).selectOption(""); await m.getByTestId("invoice-due-date").fill(iso(20)); await typeInto(pg, m.getByPlaceholder(/Net 15/), "Changed");
    await typeInto(pg, m.getByPlaceholder("Description").first(), TAG + " redesign"); await typeInto(pg, m.getByPlaceholder("Price").first(), "200");
    await save(m); await wait();
    const all = await invs(), i = all[0];
    return (loaded.join() === [iso(10), "Net 10 terms", "99.99"].join() && all.length === 1 && i.projectId === null && i.notes === "Changed" && i.totalCents === 27000 && i.dueDate.toISOString().startsWith(iso(20))) || { loaded, i };
  });
  await step("I9", "Clearing the due date and notes is saved", async () => {
    m = await editInv(TAG); await m.getByTestId("invoice-due-date").fill(""); await typeInto(pg, m.getByPlaceholder(/Net 15/), "");
    await save(m); await wait();
    const i = await last();
    return (i.dueDate === null && i.notes === null) || i;
  });
  await step("I10", "A draft whose due date has passed can still be edited", async () => {
    await p.invoice.update({ where: { id: (await last()).id }, data: { dueDate: new Date(iso(-5)) } });
    await go("/invoices"); m = await editInv(TAG); await typeInto(pg, m.getByPlaceholder(/Net 15/), "late"); await save(m); await wait();
    return ((await last()).notes === "late" && (await open()) === 0) || (await modal().innerText());
  });
  await step("I11", "Answering Cancel to Send does nothing", async () => {
    answer = false; await row(TAG).getByRole("button", { name: "Send" }).click(); await wait(800); answer = true;
    return (await last()).status === "DRAFT";
  });
  let num;
  await step("I12", "Send gives the next number, queues one email and swaps the buttons", async () => {
    const top = (await p.invoice.findFirst({ where: { accountId, invoiceNumber: { not: null } }, orderBy: { invoiceNumber: "desc" } })).invoiceNumber;
    await row(TAG).getByRole("button", { name: "Send" }).click(); await wait(2500);
    const i = await last(); num = i.invoiceNumberDisplay;
    const r = row(num), btn = [await r.getByTitle("Edit draft invoice").count(), await r.getByTitle("Delete draft invoice").count(), await r.getByTitle(/Create a new client link/).count(), await r.getByRole("button", { name: /Mark Paid/ }).count()];
    const mail = await p.notification.count({ where: { recipientEmail: client.email, type: "INVOICE_SENT" } });
    return (i.status === "SENT" && i.invoiceNumber === top + 1 && btn.join() === "0,0,1,1" && mail === 1) || { i, btn, mail, top };
  });
  await step("I13", "The copied client link opens, and a newer link replaces it", async () => {
    const copy = async () => { await row(num).getByTitle(/Create a new client link/).click(); await wait(1500); return clip(); };
    const pub = await visit(), read = async (u) => { await pub.goto(u); await pub.waitForTimeout(1000); return (await pub.locator("body").innerText()).includes(num); };
    const l1 = await copy(), first = await read(l1); await wait(2600);
    const l2 = await copy(), old = await read(l1), fresh = await read(l2);
    await pub.close();
    return (first && !old && fresh && l1 !== l2) || { first, old, fresh };
  });
  await step("I14", "Staff preview shows the same invoice", async () => {
    const [x] = await Promise.all([pg.waitForEvent("popup"), row(num).getByTitle("Preview what the client sees").click()]);
    await x.waitForTimeout(1500); const t = await x.locator("body").innerText(); await x.close();
    return (t.includes(num) && t.includes("270.00")) || t.slice(0, 200);
  });
  await step("I15", "Mark Paid records one payment and moves the totals", async () => {
    const totals = async () => (await pg.locator("main").innerText()).match(/\$[\d,]+\.\d\d/g).slice(0, 3).map((x) => +x.replace(/[$,]/g, ""));
    const a = await totals(); await row(num).getByRole("button", { name: /Mark Paid/ }).click(); await wait(2500);
    const z = await totals(), i = await last();
    return (i.status === "PAID" && i.payments.length === 1 && i.payments[0].amountCents === 27000 && Math.abs(z[1] - a[1] - 270) < 0.01 && Math.abs(a[2] - z[2] - 270) < 0.01 && a[0] === z[0]) || { a, z, i };
  });
  await step("I16", "A paid invoice cannot be voided, edited, deleted or paid again", async () => {
    const r = row(num), n = [await r.getByTitle("Void Invoice").count(), await r.getByTitle("Edit draft invoice").count(), await r.getByTitle("Delete draft invoice").count(), await r.getByRole("button", { name: /Mark Paid/ }).count()];
    return n.join() === "0,0,0,0" || n;
  });
  const te = await p.timeEntry.create({ data: { accountId, userId: "user-employee-alpha", projectId: proj.id, clientId: client.id, description: "[Overtime] " + TAG + " time [Auto-stopped: 15 minutes of inactivity - no keyboard or mouse movement]", startedAt: new Date(2024, 5, 3, 10), stoppedAt: new Date(2024, 5, 3, 10, 16, 12), durationSeconds: 972 } });
  const fromTime = async () => {
    m = await newInv(); await m.locator("select").nth(0).selectOption(client.id); await m.locator("select").nth(1).selectOption(proj.id); await wait(1200);
    const pull = m.getByRole("button", { name: "Pull Time Entries" });
    if (!(await pull.count())) { await m.getByRole("button", { name: "Cancel" }).click(); return false; }
    await pull.click(); await trash(m).first().click(); await save(m); await wait();
    return true;
  };
  await step("I17", "Invoice from time uses the project's rate, keeps the app's internal notes off the client's invoice, and sending locks the time", async () => {
    await fromTime(); let i = await last();
    const ok = i.items.length === 1 && !/Auto-stopped|Overtime/.test(i.items[0].description) && i.items[0].description.includes(TAG + " time") && i.items[0].quantity === 0.27 && i.items[0].unitPriceCents === 9550 && i.totalCents === 2579;
    await row(TAG).getByRole("button", { name: "Send" }).click(); await wait(2500);
    const e = await p.timeEntry.findUnique({ where: { id: te.id } });
    return (ok && e.isLocked && e.invoiceId === i.id) || { i, e };
  });
  await step("I18", "Billed time is not offered again", async () => (await fromTime()) === false);
  await step("I19", "Void: Cancel does nothing; with a reason the time is free again", async () => {
    const r = row((await last()).invoiceNumberDisplay);
    answer = false; await r.getByTitle("Void Invoice").click(); await wait(800); answer = true;
    const still = (await last()).status; promptText = "Wrong rate"; await r.getByTitle("Void Invoice").click(); await wait(2500);
    const v = await last(), e = await p.timeEntry.findUnique({ where: { id: te.id } });
    return (still === "SENT" && v.status === "VOID" && /Wrong rate/.test(v.notes) && !e.isLocked && !e.invoiceId) || { still, v, e };
  });
  await step("I20", "Freed time can be invoiced again; deleting that draft asks first and keeps the time", async () => {
    const made = await fromTime(), n = (await invs()).length, del = () => row(TAG).getByTitle("Delete draft invoice").click();
    await del(); await wait(500); await pg.getByRole("button", { name: "Cancel" }).last().click(); await wait(500);
    const kept = (await invs()).length === n;
    await del(); await wait(500); await pg.getByRole("button", { name: "Delete Invoice" }).last().click(); await wait(2000);
    return (made && kept && (await invs()).length === n - 1 && !!(await p.timeEntry.findUnique({ where: { id: te.id } }))) || { made, kept };
  });
  for (let i = 0; i < 12; i++) await p.invoice.create({ data: { accountId, clientId: client.id, status: "DRAFT", subtotalCents: 100, totalCents: 100, items: { create: [{ accountId, description: TAG + i, quantity: 1, unitPriceCents: 100, totalCents: 100 }] } } });
  await go("/invoices");
  await step("I21", "The status buttons filter the list", async () => {
    const bad = [];
    for (const s of ["DRAFT", "SENT", "PAID", "VOID"]) {
      await pg.locator("main").getByRole("button", { name: s, exact: true }).first().click(); await wait(300);
      const t = await rows().evaluateAll((e) => e.map((r) => r.children[4].innerText.trim()));
      if (!t.length || t.some((x) => x !== s && !(s === "SENT" && x === "OVERDUE"))) bad.push([s, t]);
    }
    await pg.getByRole("button", { name: "ALL", exact: true }).click();
    return bad.length ? bad : true;
  });
  await step("I22", "Client filter and search work together, and say when nothing matches", async () => {
    await pg.locator("main select").first().selectOption(client.id); await wait(300);
    const only = await rows().evaluateAll((e) => e.every((r) => r.innerText.includes("QAOPT"))), s = pg.getByLabel("Search invoices");
    await typeInto(pg, s, num); await wait(300); const n = await rows().count();
    await typeInto(pg, s, "zzzz"); await wait(300); const none = await pg.getByText("No invoices match").count(); await typeInto(pg, s, "");
    return (only && n === 1 && none === 1) || { only, n, none };
  });
  await step("I23", "Paging moves forward and back", async () => {
    await wait(300); const n = await rows().count(); await pg.getByLabel("Next page").click(); await wait(300);
    const n2 = await rows().count(); await pg.getByLabel("Previous page").click(); await wait(300);
    return (n === 10 && n2 === 4 && (await rows().count()) === 10) || { n, n2 };
  });
  await step("I24", "Deselect All clears the selection", async () => {
    await pg.getByTitle("Select all invoices on this page").check(); const a = await pg.getByText(/invoices? selected/).count();
    await pg.getByText("Deselect All").click();
    return a === 1 && (await pg.getByText(/invoices? selected/).count()) === 0;
  });
  await step("I25", "Select all and bulk delete removes drafts, keeps paid and void ones", async () => {
    for (let k = 0; k < 2; k++) {
      await pg.getByTitle("Select all invoices on this page").check(); await pg.getByRole("button", { name: /Delete Selected/ }).click(); await wait(500);
      await pg.getByRole("button", { name: /^Delete \d+ Invoice/ }).last().click(); await wait(2500);
    }
    const left = (await invs()).map((x) => x.status).sort().join();
    return left === "PAID,VOID" || left;
  });

  // ================= PROPOSALS =================
  await go("/proposals");
  const props = () => p.proposal.findMany({ where: { clientId: client.id }, include: { versions: { orderBy: { versionNumber: "desc" } }, signature: true }, orderBy: { createdAt: "asc" } });
  const newProp = async () => { await pg.getByRole("button", { name: /New AI Proposal/ }).click(); await wait(400); return modal(); };
  const ed = () => m.getByRole("textbox", { name: "Proposal content" });
  const editProp = async (t) => { await row(t).getByTitle("Edit draft proposal").click(); await wait(1500); return pg.getByRole("dialog", { name: "Edit proposal" }); };
  const tool = (n) => m.getByRole("button", { name: n, exact: true }).click();
  const type = (t) => pg.keyboard.type(t), key = (k) => pg.keyboard.press(k);
  const draft = () => m.getByRole("button", { name: /Draft Narrative/ }).click();
  const saveNew = () => m.getByRole("button", { name: "Save Draft Proposal" }).click();
  await step("P1", "Client, title and content are each required", async () => {
    m = await newProp(); await saveNew(); await m.locator("select").nth(0).selectOption(client.id); await saveNew();
    await typeInto(pg, m.getByPlaceholder(/Website Redesign/), TAG + " A"); await saveNew(); await wait(400);
    const t = await m.innerText();
    return ((await props()).length === 0 && /content cannot be empty/.test(t)) || t.slice(0, 300);
  });
  await step("P2", "The AI button asks for a description and a client", async () => {
    await draft(); await wait(300); const a = /describe the job/i.test(await m.getByRole("alert").first().innerText());
    await typeInto(pg, m.locator("textarea"), "Job"); await m.locator("select").nth(0).selectOption(""); await draft(); await wait(300);
    const z = /select a client/i.test(await m.getByRole("alert").first().innerText()); await m.locator("select").nth(0).selectOption(client.id);
    return (a && z) || { a, z };
  });
  await step("P3", "Add, price and remove deliverables; the drafted table matches", async () => {
    await m.getByText("+ Add Deliverable").click(); await typeInto(pg, m.getByPlaceholder("Deliverable Name").last(), "App store launch"); await typeInto(pg, m.getByPlaceholder("Price").last(), "1234.56");
    await trash(m).first().click(); await draft(); await wait(2500);
    const t = await ed().innerText();
    return (t.includes("App store launch") && t.includes("$1,234.56") && t.includes("$5,734.56") && !t.includes("Website Architecture") && /AI generations left/.test(await m.innerText())) || t.slice(-400);
  });
  await step("P4", "The draft can be edited by hand and saved with its price table", async () => {
    await ed().locator("h3").first().click(); await key("End"); await type(" EDITED"); await m.getByRole("button", { name: /Manual Editor/ }).click();
    const hidden = (await m.getByRole("button", { name: /Draft Narrative/ }).count()) === 0; await saveNew(); await wait(2000);
    const h = (await props())[0]?.versions[0].contentHtml || "";
    return (hidden && /EDITED/.test(h) && /<table/.test(h) && /text-align: right/.test(h)) || { hidden, h: h.slice(0, 300) };
  });
  await step("P5", "Every editor tool works and switches off again", async () => {
    m = await editProp(TAG + " A"); const bad = [], html = () => ed().innerHTML();
    const reset = async (t) => { await ed().click(); await key("Control+A"); await key("Delete"); await m.getByLabel("Text style").selectOption("p"); await type(t); await key("Control+A"); };
    for (const [n, re] of [["Bold", /<b>word/], ["Italic", /<i>word/], ["Underline", /<u>word/], ["Strikethrough", /<(s|strike)>word/], ["Bulleted list", /<ul>\s*<li>word/], ["Numbered list", /<ol>\s*<li>word/]]) {
      await reset("word"); await tool(n); await wait(100);
      if (!re.test(await html())) bad.push([n, await html()]);
      if ((await m.getByRole("button", { name: n, exact: true }).getAttribute("aria-pressed")) !== "true") bad.push(n + " button not lit");
      await tool(n); if (re.test(await html())) bad.push([n + " off", await html()]);
    }
    for (const v of ["h2", "h3", "blockquote"]) {
      await reset("word"); await m.getByLabel("Text style").selectOption(v); if (!(await html()).includes("<" + v)) bad.push([v, await html()]);
      await m.getByLabel("Text style").selectOption("p"); if ((await html()).includes("<" + v)) bad.push([v + " back to normal", await html()]);
    }
    await reset("word"); await key("Control+B"); if (!/<b>word/.test(await html())) bad.push("Ctrl+B");
    await tool("Clear formatting"); if (/<b>/.test(await html())) bad.push("clear formatting");
    await reset("one"); await tool("Bold"); await tool("Undo"); if (/<b>/.test(await html())) bad.push("undo");
    await tool("Redo"); if (!/<b>one/.test(await html())) bad.push("redo");
    await reset("one"); await key("Control+A"); await key("Delete"); await type("new"); for (let i = 0; i < 5 && !(await html()).includes("one"); i++) await key("Control+Z");
    if (!(await html()).includes("one")) bad.push(["undo after deleting everything", await html()]);
    await reset("one"); dialogs = []; await key("End"); await tool("Add link"); if (!dialogs.some((d) => /Select the text/.test(d))) bad.push("link without a selection");
    promptText = "javascript:alert(1)"; await key("Control+A"); await tool("Add link"); if (/href="javascript:/.test(await html())) bad.push("javascript link accepted");
    return bad.length ? bad : true;
  });
  await step("P6", "An emptied proposal is refused, and Cancel keeps the old text", async () => {
    await ed().click(); await key("Control+A"); await key("Delete"); await m.getByRole("button", { name: "Save changes" }).click(); await wait(500);
    const t = /content is required/.test(await m.innerText()); await m.getByRole("button", { name: "Cancel" }).click(); await wait(300);
    return t && /EDITED/.test((await props())[0].versions[0].contentHtml);
  });
  await step("P7", "Edit title and text, save and reopen: same content", async () => {
    m = await editProp(TAG + " A"); await typeInto(pg, m.locator("input").first(), TAG + " B"); await ed().click(); await key("Control+Home"); await type("START ");
    await m.getByRole("button", { name: "Save changes" }).click(); await wait(2000);
    m = await editProp(TAG + " B"); const t = await ed().innerText(); await m.getByLabel("Close").click();
    return (t.startsWith("START") && t.includes("$5,734.56")) || t.slice(0, 100);
  });
  await step("P8", "Send: Cancel does nothing; OK locks the version and queues one email", async () => {
    const send = () => row(TAG + " B").getByRole("button", { name: "Send" }).click();
    answer = false; await send(); await wait(600); answer = true; const a = (await props())[0].status;
    await send(); await wait(2500); const x = (await props())[0];
    return (a === "DRAFT" && x.status === "SENT" && x.versions[0].isLocked && !!x.versions[0].contentHash && (await p.notification.count({ where: { recipientEmail: client.email, type: "PROPOSAL_SENT" } })) === 1) || { a, x };
  });
  const copyP = async (t) => { await row(t).getByTitle(/Create a new client link/).click(); await wait(1500); return clip(); };
  await step("P9", "Client sees the formatting, must accept the terms, signs once; the signed PDF downloads", async () => {
    const pub = await visit(); await pub.goto(await copyP(TAG + " B")); await pub.waitForTimeout(2000);
    const weight = await pub.locator(".rich-text h3").first().evaluate((e) => getComputedStyle(e).fontWeight), sign = pub.getByRole("button", { name: /Accept & Digitally Sign/ });
    await typeInto(pub, pub.getByPlaceholder("/s/ Jane Doe"), "QA Signer"); await sign.click(); await pub.waitForTimeout(800);
    const before = (await props())[0].status; await pub.locator("form input[type=checkbox]").check(); await sign.click(); await pub.waitForTimeout(2500);
    const sealed = /Digitally Sealed/i.test(await pub.locator("body").innerText()), again = await sign.count(); await pub.close();
    await go("/proposals"); const [dl] = await Promise.all([pg.waitForEvent("download"), row(TAG + " B").getByText("Signed PDF").click()]);
    const pdf = fs.readFileSync(await dl.path()).slice(0, 5).toString(), x = (await props())[0];
    return (weight === "700" && before === "SENT" && x.status === "SIGNED" && !!x.signature && again === 0 && sealed && pdf === "%PDF-") || { weight, before, s: x.status, again, sealed, pdf };
  });
  await step("P10", "Client declines with a reason and the list shows it", async () => {
    m = await newProp(); await m.getByRole("button", { name: /Manual Editor/ }).click(); await m.locator("select").nth(0).selectOption(client.id); await m.locator("select").nth(1).selectOption(proj.id);
    await typeInto(pg, m.getByPlaceholder(/Website Redesign/), TAG + " D"); await ed().click(); await type("Plan"); await saveNew(); await wait(2000);
    await row(TAG + " D").getByRole("button", { name: "Send" }).click(); await wait(2500);
    const pub = await visit(); await pub.goto(await copyP(TAG + " D")); await pub.waitForTimeout(2000); await pub.getByRole("button", { name: /Decline/ }).first().click();
    await typeInto(pub, pub.getByPlaceholder(/Reason/), "Too dear"); await pub.getByRole("button", { name: "Confirm Decline" }).click(); await pub.waitForTimeout(2000);
    const t = await pub.locator("body").innerText(); await pub.close(); await go("/proposals"); const x = (await props()).at(-1);
    return (x.status === "DECLINED" && x.declineReason === "Too dear" && x.projectId === proj.id && /Declined/i.test(t) && /DECLINED/.test(await row(TAG + " D").innerText())) || x;
  });
  for (let i = 0; i < 3; i++) await p.proposal.create({ data: { accountId, clientId: client.id, title: TAG + " bulk" + i, status: "DRAFT", versions: { create: { accountId, versionNumber: 1, contentHtml: "<p>x</p>" } } } });
  await go("/proposals");
  const search = pg.getByLabel("Search by title, client or project...");
  await step("P11", "Search, status and client filters, and Clear", async () => {
    await typeInto(pg, search, TAG + " bulk"); await wait(300); const n = await rows().count(); await typeInto(pg, search, "");
    await pg.locator("main select").nth(0).selectOption("SIGNED"); await pg.locator("main select").nth(1).selectOption(client.id); await wait(300);
    const k = await rows().allInnerTexts(); await pg.getByRole("button", { name: /Clear/ }).click(); await wait(300);
    return (n === 3 && k.length === 1 && k[0].includes(TAG + " B") && (await pg.locator("main select").nth(0).inputValue()) === "ALL") || { n, k };
  });
  await step("P12", "Delete one (Cancel first), then bulk delete the other drafts", async () => {
    const del = () => row(TAG + " bulk0").getByTitle("Delete Proposal").click(), count = async () => (await props()).length;
    await del(); await wait(400); await pg.getByRole("button", { name: "Cancel" }).last().click(); await wait(300); const a = await count();
    await del(); await wait(400); await pg.getByRole("button", { name: "Delete Proposal", exact: true }).last().click(); await wait(2000); const z = await count();
    await typeInto(pg, search, TAG + " bulk"); await wait(300); await pg.locator("thead input[type=checkbox]").check(); await pg.getByRole("button", { name: /Delete Selected/ }).click(); await wait(400);
    await pg.getByRole("button", { name: /^Delete 2 Proposal/ }).last().click(); await wait(2000);
    const y = (await props()).map((x) => x.status).sort().join();
    return (a === 5 && z === 4 && y === "DECLINED,SIGNED") || { a, z, y };
  });
  await step("X1", "No page or server errors during all of this", async () => errs.length === 0 || errs.slice(0, 5));

  await p.invoice.deleteMany({ where: { clientId: client.id } }); await p.proposal.deleteMany({ where: { clientId: client.id } });
  await p.timeEntry.deleteMany({ where: { clientId: client.id } }); await p.project.delete({ where: { id: proj.id } }); await p.client.delete({ where: { id: client.id } });
  await p.notification.deleteMany({ where: { recipientEmail: client.email } });
  await b.close(); await p.$disconnect();
  console.log(`OPTIONS ${pass}/${pass + fail} passed`);
})().catch((e) => { console.log("CRASH", e.message); process.exit(1); });
