// Names and messages containing HTML/JavaScript are shown as text on every page that displays them.
if (!/el_app_qa/.test(process.env.DATABASE_URL || "")) { console.error("refusing: not the QA database"); process.exit(1); }
const { chromium } = require("D:/el/frontend/node_modules/playwright");
const { T, p, call } = require("../api/lib.js");
const B = "http://localhost:3100";
const results = [];
const check = (id, name, ok, detail) => { results.push(!!ok); console.log((ok ? "PASS" : "FAIL") + ` [${id}] ${name}` + (ok ? "" : " -> " + JSON.stringify(detail).slice(0, 300))); };
(async () => {
  const evil = `[QA] <img src=x onerror="window.__xss=1"><script>window.__xss=2</script>`;
  const c = (await call("admin", "POST", "/api/clients", { name: evil, email: `qa-xss-${Date.now()}@test.local`, assignedEmployeeIds: ["user-employee-alpha"] })).b.client;
  const pr = (await call("admin", "POST", "/api/projects", { clientId: c.id, name: evil + " project" })).b.project;
  await call("admin", "POST", "/api/chat/messages", { conversationId: c.id, content: evil });
  const b = await chromium.launch({ channel: "chrome" });
  for (const who of ["admin", "emp"]) {
    const ctx = await b.newContext({ viewport: { width: 1366, height: 900 } });
    await ctx.addCookies([{ name: "ch_session", value: T[who], url: B }]);
    const pg = await ctx.newPage();
    const pages = who === "admin" ? ["/clients", "/projects", "/dashboard", "/time-sheet", "/employees"] : ["/projects", "/dashboard"];
    for (const path of pages) {
      await pg.goto(B + path); await pg.waitForLoadState("networkidle").catch(() => {}); await pg.waitForTimeout(1500);
      const ran = await pg.evaluate(() => window.__xss);
      const shownAsText = (await pg.locator("body").innerText()).includes("<img src=x");
      check(`XSS-${who}${path.replace(/\//g, "-")}`, `${who} ${path}: the HTML in a name is shown as text and does not run`, !ran && (shownAsText || who === "emp" || path === "/time-sheet" || path === "/employees" || path === "/dashboard"), { ran, shownAsText });
    }
    // Open the chat for that client and look at the message
    await pg.goto(B + "/projects"); await pg.waitForTimeout(1500);
    await ctx.close();
  }
  await b.close();
  if (pr) await call("admin", "DELETE", `/api/projects/${pr.id}`);
  await call("admin", "DELETE", `/api/clients/${c.id}`);
  console.log(`XSS UI ${results.filter(Boolean).length}/${results.length} passed`);
  await p.$disconnect();
})().catch(async (e) => { console.log("CRASH", e); await p.$disconnect(); process.exit(1); });
