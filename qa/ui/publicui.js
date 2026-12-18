// Pages without a staff sign-in (sign-in page, client portal, invoice and proposal links) and the staff previews,
// at the ten screen sizes of the full audit: no page errors, nothing wider than the screen, content shown.
if (!/el_app_qa/.test(process.env.DATABASE_URL || "")) { console.error("refusing: not the QA database"); process.exit(1); }
const pw = require("D:/el/frontend/node_modules/playwright");
const { T, call, p } = require("../api/lib.js");
const fs = require("fs");
const FF = process.env.QA_BROWSER === "firefox";
const B = "http://localhost:3100", OUT = __dirname + "/../results/public/", TAG = "[QA] public";
fs.mkdirSync(OUT, { recursive: true });
const SIZES = [[320, 568], [375, 667], [390, 844], [430, 932], [768, 1024], [1024, 768], [1280, 720], [1366, 768], [1440, 900], [1920, 1080]];
const results = [];
const check = (id, name, ok, info) => { results.push(!!ok); console.log((ok ? "PASS" : "FAIL") + ` [${id}] ${name}` + (ok ? "" : " -> " + JSON.stringify(info ?? null).slice(0, 400))); };

(async () => {
  const made = {};
  try {
    // A client with a portal, a sent invoice and a sent proposal, made through the API
    let r = await call("admin", "POST", "/api/clients", { name: TAG + " client", email: "qa-public@clienthub.local", company: "Public Test Ltd" });
    made.client = r.b.client.id; const portal = r.b.portalUrl;
    r = await call("admin", "POST", "/api/projects", { clientId: made.client, name: TAG + " project" });
    made.project = r.b.project.id;
    r = await call("admin", "POST", "/api/invoices", { clientId: made.client, projectId: made.project, items: [{ description: TAG + " design work with a long description that has to wrap on small phones", quantity: 12.5, unitPriceCents: 9550 }, { description: "Hosting", quantity: 1, unitPriceCents: 2000 }] });
    made.invoice = r.b.invoice.id;
    r = await call("admin", "PATCH", `/api/invoices/${made.invoice}`, { action: "SEND" }); const invoiceUrl = r.b.invoiceUrl;
    r = await call("admin", "POST", "/api/proposals", { clientId: made.client, projectId: made.project, title: TAG + " proposal", contentHtml: "<h2>Scope</h2><p>Design and build.</p><ul><li>One</li><li>Two</li></ul><table style=\"width:100%\"><tr><td>Design</td><td>$1,500.00</td></tr></table>" });
    made.proposal = r.b.proposal.id;
    r = await call("admin", "PATCH", `/api/proposals/${made.proposal}`, { action: "SEND", ownerReviewed: true }); const proposalUrl = r.b.proposalUrl;
    check("PB0", "Test records were made", !!(portal && invoiceUrl && proposalUrl), { portal, invoiceUrl, proposalUrl });
    const pages = [
      ["sign-in", "/login", null, /Sign In/],
      ["client portal", portal, null, new RegExp(TAG.replace(/[[\]]/g, "\\$&") + " project")],
      ["invoice link", invoiceUrl, null, /Hosting/],
      ["proposal link", proposalUrl, null, /Design and build/],
      ["invoice preview", `/invoices/${made.invoice}/preview`, "admin", /Hosting/],
      ["proposal preview", `/proposals/${made.proposal}/preview`, "admin", /Design and build/],
    ];
    const b = await (FF ? pw.firefox.launch({ channel: "moz-firefox" }) : pw.chromium.launch({ channel: "chrome" }));
    for (const [name, path, who, want] of pages) {
      const bad = [];
      for (const [w, h] of SIZES) {
        const c = await b.newContext({ viewport: { width: w, height: h } });
        if (who) await c.addCookies([{ name: "ch_session", value: T[who], url: B }]);
        const pg = await c.newPage(); const errs = []; pg.on("pageerror", (e) => errs.push(e.message));
        await pg.goto(B + path); await pg.waitForLoadState("networkidle", { timeout: 10000 }).catch(() => {}); await pg.waitForTimeout(600);
        const r2 = await pg.evaluate(() => ({ over: document.documentElement.scrollWidth - document.documentElement.clientWidth, text: document.body.innerText }));
        if (r2.over > 1 || !want.test(r2.text) || errs.length) { bad.push({ w, over: r2.over, found: want.test(r2.text), errs: errs.slice(0, 2) }); await pg.screenshot({ path: OUT + name.replace(/\W+/g, "-") + "-" + w + ".png", fullPage: true }); }
        if (w === 375 || w === 1440) await pg.screenshot({ path: OUT + "ok-" + name.replace(/\W+/g, "-") + "-" + w + ".png", fullPage: true });
        await c.close();
      }
      check("PB " + name, `${name}: shown at all 10 sizes (320 to 1920 wide) without sideways scrolling or errors`, bad.length === 0, bad);
    }
    await b.close();
  } finally {
    if (made.invoice) { await p.invoiceItem.deleteMany({ where: { invoiceId: made.invoice } }); await p.invoice.deleteMany({ where: { id: made.invoice } }); }
    if (made.proposal) await p.proposal.deleteMany({ where: { id: made.proposal } });
    if (made.project) await p.project.deleteMany({ where: { id: made.project } });
    if (made.client) await p.client.deleteMany({ where: { id: made.client } });
    await p.notification.deleteMany({ where: { recipientEmail: "qa-public@clienthub.local" } });
    await p.$disconnect();
    console.log(`PUBLIC PAGES ${results.filter(Boolean).length}/${results.length} passed`);
  }
})().catch((e) => { console.log("CRASH", e.message); process.exit(1); });
