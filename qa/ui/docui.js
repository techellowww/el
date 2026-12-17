// Invoice form (decimal quantities, editing drafts) and the proposal text editor, through the real pages.
if (!/el_app_qa/.test(process.env.DATABASE_URL || "")) { console.error("refusing: not the QA database"); process.exit(1); }
const pw = require("D:/el/frontend/node_modules/playwright");
const FF = process.env.QA_BROWSER === "firefox"; // the installed Firefox, with a temporary profile
// Playwright's fill() adds to a field in the installed Firefox instead of replacing its text: type like a person
const typeInto = async (pg, loc, v) => { if (!FF || (await loc.getAttribute("type")) === "date") return loc.fill(v); await loc.click(); await pg.keyboard.press("Control+A"); await pg.keyboard.press("Delete"); if (v) await pg.keyboard.type(v); };
const { T, p } = require("../api/lib.js");
const fs = require("fs");
const B = "http://localhost:3100", OUT = __dirname + "/../results/docui/"; fs.mkdirSync(OUT, { recursive: true });
const P = "proj-bakery-redesign", TAG = "[QA] doc";
const results = [];
const check = (id, name, ok, info) => { results.push(!!ok); console.log((ok ? "PASS" : "FAIL") + ` [${id}] ${name}` + (ok ? "" : " -> " + JSON.stringify(info))); };
(async () => {
  const clean = async () => { await p.invoice.deleteMany({ where: { OR: [{ notes: { contains: TAG } }, { items: { some: { description: { contains: TAG } } } }] } }); await p.timeEntry.deleteMany({ where: { description: { contains: TAG } } }); await p.proposal.deleteMany({ where: { title: { contains: TAG } } }); };
  await clean();
  const proj = await p.project.findUnique({ where: { id: P }, include: { client: true } });
  for (const sec of [972, 1296, 60]) await p.timeEntry.create({ data: { accountId: proj.accountId, userId: "user-employee-alpha", projectId: P, clientId: proj.clientId, description: TAG, startedAt: new Date(2024, 4, 1, 9), stoppedAt: new Date(2024, 4, 1, 9, 0, sec), durationSeconds: sec } });
  const b = await (FF ? pw.firefox.launch({ channel: "moz-firefox" }) : pw.chromium.launch({ channel: "chrome" }));
  const c = await b.newContext({ viewport: { width: 1366, height: 1000 } });
  await c.addCookies([{ name: "ch_session", value: T.admin, url: B }]);
  const pg = await c.newPage(); const errs = []; pg.on("pageerror", (e) => errs.push(e.message));
  let dialogs = []; pg.on("dialog", (d) => { dialogs.push(d.message()); d.accept(d.type() === "prompt" ? "example.com" : undefined); });
  const modal = () => pg.locator("div.fixed.inset-0.z-50").last();

  // ---- Invoice
  await pg.goto(B + "/invoices"); await pg.waitForTimeout(2500);
  await pg.getByRole("button", { name: /New Invoice/ }).click();
  let m = modal();
  await m.locator("select").nth(0).selectOption(proj.clientId); await m.locator("select").nth(1).selectOption(P);
  await m.getByRole("button", { name: "Pull Time Entries" }).click(); await pg.waitForTimeout(300);
  const qty = await m.getByPlaceholder("Qty").evaluateAll((e) => e.map((x) => [x.value, x.checkValidity()]));
  check("DC1", "Pulled time such as 0.27 h is accepted by the quantity field", qty.some((x) => x[0] === "0.27") && qty.every((x) => x[1]), qty);
  await m.getByPlaceholder("Qty").first().click(); await pg.keyboard.press("Control+A"); await pg.keyboard.press("Delete"); await pg.keyboard.type("0.5");
  await m.getByPlaceholder("Price").first().click(); await pg.keyboard.press("Control+A"); await pg.keyboard.press("Delete"); await pg.keyboard.type("85.50");
  check("DC2", "0.5 and 85.50 can be typed digit by digit", (await m.getByPlaceholder("Qty").first().inputValue()) === "0.5" && (await m.getByPlaceholder("Price").first().inputValue()) === "85.50");
  await typeInto(pg, m.getByPlaceholder(/Net 15/), TAG);
  const shown = (await m.getByText(/Subtotal:/).innerText()).replace(/[^\d.]/g, "");
  await m.getByRole("button", { name: "Save Draft Invoice" }).click(); await pg.waitForTimeout(2500);
  let inv = await p.invoice.findFirst({ where: { notes: TAG }, include: { items: true } });
  check("DC3", "The draft saves and its total equals the subtotal shown", inv && inv.status === "DRAFT" && (inv.totalCents / 100).toFixed(2) === Number(shown).toFixed(2), { shown, total: inv?.totalCents });
  const row = () => pg.locator("tbody tr").filter({ hasText: "DRAFT" }).first();
  await pg.screenshot({ path: OUT + "invoice-list.png" });
  await row().getByRole("button", { name: /^DRAFT/ }).click(); m = modal(); await pg.waitForTimeout(800);
  check("DC4", "Clicking the draft opens it with its lines", (await m.getByRole("heading", { name: "Edit Draft Invoice" }).count()) === 1 && (await m.getByPlaceholder("Qty").count()) === inv.items.length && (await m.locator("select").nth(1).inputValue()) === P);
  await pg.screenshot({ path: OUT + "invoice-edit.png" });
  await typeInto(pg, m.getByPlaceholder("Description").first(), TAG + " changed"); await typeInto(pg, m.getByPlaceholder("Qty").first(), "2");
  await m.getByRole("button", { name: "Save Changes" }).click(); await pg.waitForTimeout(2500);
  const after = await p.invoice.findUnique({ where: { id: inv.id }, include: { items: true } });
  check("DC5", "Edits are saved and time entries stay attached", after.items.length === inv.items.length && after.items.some((i) => i.description === TAG + " changed" && i.totalCents === 17100) && after.items.filter((i) => i.timeEntryId).length === inv.items.filter((i) => i.timeEntryId).length && after.totalCents === after.items.reduce((s, i) => s + i.totalCents, 0), after);
  const [pop] = await Promise.all([pg.waitForEvent("popup"), row().getByTitle("Preview what the client sees").click()]); await pop.waitForTimeout(1500);
  check("DC6", "A draft can be previewed", (await pop.locator("body").innerText()).includes(TAG + " changed")); await pop.close();
  await row().getByRole("button", { name: "Send" }).click(); await pg.waitForTimeout(3000);
  const sent = await p.invoice.findUnique({ where: { id: inv.id } });
  check("DC7", "Sending gives it a number", sent.status === "SENT" && (await pg.locator("tbody").innerText()).includes(sent.invoiceNumberDisplay), { sent, dialogs });
  const r = await pg.evaluate(async ([id, cl]) => { const x = await fetch("/api/invoices/" + id, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "UPDATE", clientId: cl, items: [{ description: "x", quantity: 1, unitPriceCents: 1 }] }) }); return [x.status, await x.json()]; }, [inv.id, proj.clientId]);
  check("DC8", "A sent invoice cannot be edited", r[0] === 400 && (await p.invoice.findUnique({ where: { id: inv.id } })).totalCents === sent.totalCents, r);

  // ---- Proposal editor
  await pg.goto(B + "/proposals"); await pg.waitForTimeout(2500);
  await pg.getByRole("button", { name: /New AI Proposal/ }).click(); m = modal();
  await m.locator("select").nth(0).selectOption(proj.clientId); await typeInto(pg, m.getByPlaceholder(/Website Redesign/), TAG);
  await m.getByPlaceholder("Price").first().click(); await pg.keyboard.press("Control+A"); await pg.keyboard.press("Delete"); await pg.keyboard.type("1520.50");
  check("DC9", "A price such as 1520.50 can be typed digit by digit and is accepted", (await m.getByPlaceholder("Price").first().inputValue()) === "1520.50" && await m.getByPlaceholder("Price").first().evaluate((e) => e.checkValidity()));
  const ed = m.getByRole("textbox", { name: "Proposal content" });
  const tool = (n) => m.getByRole("button", { name: n, exact: true }).click();
  await ed.click(); await pg.keyboard.type("Scope"); await m.getByLabel("Text style").selectOption("h2");
  await pg.keyboard.press("Enter"); await m.getByLabel("Text style").selectOption("p"); await pg.keyboard.type("We build a "); await tool("Bold"); await pg.keyboard.type("mobile"); await tool("Bold"); await pg.keyboard.type(" app"); await pg.keyboard.press("Enter");
  await tool("Bulleted list"); await pg.keyboard.type("Design"); await pg.keyboard.press("Enter"); await pg.keyboard.type("Testing"); await pg.keyboard.press("Enter"); await pg.keyboard.press("Enter"); await tool("Strikethrough"); await pg.keyboard.type("old"); await tool("Strikethrough");
  await pg.keyboard.press("Enter"); await pg.keyboard.type("site"); await pg.keyboard.press("Shift+Home"); await tool("Add link");
  let html = await ed.innerHTML();
  check("DC10", "The toolbar makes a heading, bold, list, strikethrough and link", /<h2>Scope<\/h2>/.test(html) && /<b>mobile<\/b>/.test(html) && /<li>Design<\/li><li>Testing<\/li>/.test(html) && /<(strike|s)>old/.test(html) && /href="https:\/\/example.com"/.test(html), html);
  await pg.screenshot({ path: OUT + "editor.png" });
  await m.getByRole("button", { name: "Save Draft Proposal" }).click(); await pg.waitForTimeout(2500);
  const prop = await p.proposal.findFirst({ where: { title: TAG }, include: { versions: true } });
  const saved = prop?.versions[0].contentHtml || "";
  check("DC11", "The formatting is saved", /<h2>Scope/.test(saved) && /<b>mobile/.test(saved) && /<ul>/.test(saved) && /<(strike|s)>/.test(saved) && /example\.com/.test(saved), saved);
  await pg.goto(B + `/proposals/${prop.id}/preview`); await pg.waitForTimeout(1500);
  const look = await pg.evaluate(() => { const q = (s) => getComputedStyle(document.querySelector(".rich-text " + s)); return { h: parseFloat(q("h2").fontSize) > parseFloat(q("p").fontSize), w: q("h2").fontWeight, l: q("ul").listStyleType }; });
  check("DC12", "The client's view shows headings and bullets as such", look.h && look.w === "700" && look.l === "disc", look);
  await pg.screenshot({ path: OUT + "preview.png" });

  // AI draft into the editor, and a dropped connection
  await pg.goto(B + "/proposals"); await pg.waitForTimeout(2500); await pg.getByRole("button", { name: /New AI Proposal/ }).click(); m = modal();
  await m.locator("select").nth(0).selectOption(proj.clientId); await typeInto(pg, m.locator("textarea"), "We want mobile APP application using react");
  let fails = 1, calls = 0;
  await pg.route("**/api/proposals", (x) => { if (x.request().method() !== "POST") return x.continue(); calls++; return fails-- > 0 ? x.abort("connectionreset") : x.continue(); });
  await m.getByRole("button", { name: /Draft Narrative/ }).click(); await pg.waitForTimeout(5000);
  const text = await m.getByRole("textbox", { name: "Proposal content" }).innerText();
  check("DC13", "One dropped connection is retried and the draft appears as formatted text", calls === 2 && /Executive Summary/.test(text) && /Total Investment/.test(text) && !/<h3>/.test(text), { calls, text: text.slice(0, 200) });
  check("DC14", "The page says when the standard template was used", (await m.getByRole("status").innerText().catch(() => "")).includes("standard template"));
  await pg.screenshot({ path: OUT + "ai.png" });
  fails = 9; await m.getByRole("button", { name: /Draft Narrative/ }).click(); await pg.waitForTimeout(3500);
  check("DC15", "Offline: a clear message, and the text is kept", /Could not reach the server/.test(await m.innerText()) && /Executive Summary/.test(await m.getByRole("textbox", { name: "Proposal content" }).innerText()));
  // Paste: keep structure, drop styling and scripts
  const e2 = m.getByRole("textbox", { name: "Proposal content" }); await e2.click(); await pg.keyboard.press("Control+A"); await pg.keyboard.press("Delete");
  const rich = '<p class="x" style="color:red" onclick="a()">Hi <b>you</b></p><img src=x onerror="window.__x=1"><script>window.__x=1</script>';
  if (FF) {
    // Firefox ignores made-up paste events: a real copy and paste (headless Firefox has its own clipboard)
    await pg.evaluate(() => { const d = document.createElement("div"); d.id = "src"; d.innerHTML = '<p class="x" style="color:red">Hi <b>you</b></p><p>end</p>'; document.querySelector("form").prepend(d); getSelection().selectAllChildren(d); });
    await pg.keyboard.press("Control+C"); await pg.evaluate(() => document.getElementById("src").remove()); await e2.click(); await pg.keyboard.press("Control+V");
  } else await e2.evaluate((el, html) => { const d = new DataTransfer(); d.setData("text/html", html); el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: d, bubbles: true, cancelable: true })); }, rich);
  await pg.waitForTimeout(500); html = await e2.innerHTML();
  check("DC16", "Pasted text keeps its formatting but no styles or scripts", /<b>you<\/b>/.test(html) && !/color|class=|onclick|onerror|script/.test(html) && !(await pg.evaluate(() => window.__x)), html);
  await pg.setViewportSize({ width: 375, height: 800 }); await pg.waitForTimeout(500);
  check("DC17", "The editor fits a phone", await m.getByRole("toolbar").evaluate((e) => e.scrollWidth <= e.clientWidth + 1 && e.getBoundingClientRect().right <= innerWidth));
  await pg.screenshot({ path: OUT + "phone.png" });
  check("DC18", "No page errors", errs.length === 0, errs);
  await clean(); await b.close();
  console.log(`DOC UI ${results.filter(Boolean).length}/${results.length} passed`); await p.$disconnect();
})().catch((e) => { console.log("CRASH", e.message); process.exit(1); });
