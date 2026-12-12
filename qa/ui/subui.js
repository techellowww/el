if (!/el_app_qa/.test(process.env.DATABASE_URL || "")) { console.error("refusing"); process.exit(1); }
const { chromium } = require("D:/el/frontend/node_modules/playwright");
const { T } = require("../api/api.js");
const B = "http://localhost:3100";
(async () => {
  const b = await chromium.launch({ channel: "chrome" });
  for (const vp of [{ width: 1366, height: 900 }, { width: 390, height: 844 }]) {
    const ctx = await b.newContext({ viewport: vp });
    await ctx.addCookies([{ name: "ch_session", value: T.admin, url: B }]);
    const pg = await ctx.newPage();
    const log = [];
    pg.on("pageerror", (e) => log.push("PAGEERR " + e.message.slice(0, 200)));
    pg.on("console", (m) => { if (m.type() === "error") log.push("CONSOLE " + m.text().slice(0, 200)); });
    pg.on("response", async (r) => { if (r.url().includes("sub-projects")) log.push(r.status() + " " + r.request().method() + " " + r.url().replace(B, "") + " " + (await r.text().catch(() => "")).slice(0, 200)); });
    await pg.goto(B + "/projects", { timeout: 120000 }); await pg.waitForLoadState("networkidle", { timeout: 60000 }).catch(() => {}); await pg.waitForTimeout(1500);
    const btns = pg.locator("[data-testid^=add-subproject-btn-]");
    const n = await btns.count();
    console.log(vp.width, "buttons:", n);
    for (let i = 0; i < Math.min(n, 3); i++) {
      const btn = btns.nth(i);
      await btn.scrollIntoViewIfNeeded();
      await btn.click(); await pg.waitForTimeout(600);
      const inp = pg.getByTestId("subproject-name-input");
      if (!(await inp.isVisible().catch(() => false))) { console.log(`FAIL [SUB-${vp.width}-${i}] modal did not open`); await pg.screenshot({ path: __dirname + "/../results/sub-" + vp.width + "-" + i + ".png" }); continue; }
      const name = "QA sub " + vp.width + "-" + i + "-" + Date.now().toString().slice(-5);
      await inp.fill(name);
      const sub = pg.getByTestId("submit-subproject-btn");
      console.log(i, "submit enabled:", await sub.isEnabled());
      await sub.click().catch((e) => console.log(i, "click err", e.message.split("\n")[0]));
      await pg.getByTestId("subproject-name-input").waitFor({ state: "hidden", timeout: 15000 }).catch(() => {}); await pg.waitForTimeout(800);
      const still = await inp.isVisible().catch(() => false);
      const shown = await pg.getByText(name).count();
      console.log((!still && shown > 0 ? "PASS" : "FAIL") + ` [SUB-${vp.width}-${i}] Add a sub task from the Projects page (modal closes, task listed)`);
      if (still) { await pg.screenshot({ path: __dirname + "/../results/sub-" + vp.width + "-" + i + ".png" }); await pg.keyboard.press("Escape"); }
    }
    console.log(log.join("\n"));
    await ctx.close();
  }
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
