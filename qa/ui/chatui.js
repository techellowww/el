// Chat in the real UI between an admin and an employee on two browsers, plus the admin's own timer.
if (!/el_app_qa/.test(process.env.DATABASE_URL || "")) { console.error("refusing: not the QA database"); process.exit(1); }
const { chromium } = require("D:/el/frontend/node_modules/playwright");
const { T } = require("../api/api.js");
const B = "http://localhost:3100", TAG = "UICHAT " + Date.now().toString().slice(-5);
const res = []; const ok = (id, n, pass, x = "") => { res.push(pass); console.log((pass ? "PASS" : "FAIL") + " [" + id + "] " + n + (x ? " -> " + x : "")); };
(async () => {
  const b = await chromium.launch({ channel: "chrome", args: ["--auto-select-desktop-capture-source=Entire screen", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] });
  const errs = [];
  const open = async (who) => { const c = await b.newContext({ viewport: { width: 1366, height: 900 } }); await c.addCookies([{ name: "ch_session", value: T[who], url: B }]); const pg = await c.newPage(); pg.on("dialog", (d) => d.accept()); pg.on("pageerror", (e) => errs.push(who + ": " + e.message)); await pg.goto(B + "/dashboard"); await pg.waitForTimeout(3000); return pg; };
  const a = await open("admin"), e = await open("emp");
  const openGeneral = async (pg) => {
    await pg.getByRole("button", { name: "Open Team Chat" }).click({ force: true }); await pg.waitForTimeout(2000);
    const gen = pg.getByRole("button", { name: /General|Team/ }).first(); if (await gen.count()) { await gen.click().catch(() => {}); await pg.waitForTimeout(1500); }
  };
  await openGeneral(a); await openGeneral(e);
  const box = (pg) => pg.locator("textarea, input[placeholder*='essage']").last();
  await box(e).fill(TAG + " hi admin"); await box(e).press("Enter");
  let seen = false; for (let i = 0; i < 20 && !seen; i++) { await a.waitForTimeout(500); seen = (await a.getByText(TAG + " hi admin").count()) > 0; }
  ok("U1", "Employee's message appears in the admin's open chat within 10s", seen);
  await box(a).fill(TAG + " hi employee"); await box(a).press("Enter");
  seen = false; for (let i = 0; i < 20 && !seen; i++) { await e.waitForTimeout(500); seen = (await e.getByText(TAG + " hi employee").count()) > 0; }
  ok("U2", "Admin's reply appears in the employee's open chat within 10s", seen);
  ok("U3", "Chat shows as connected (live)", /Connected|Online|Live/i.test(await a.locator("body").innerText()) || (await a.getByTitle("Chat Connected").count()) > 0);
  await a.screenshot({ path: __dirname + "/../results/e2e/chat-admin.png" });
  // unread badge for a closed drawer
  await a.keyboard.press("Escape"); await a.getByRole("button", { name: /Close/ }).first().click().catch(() => {}); await a.waitForTimeout(800);
  await a.goto(B + "/dashboard"); await a.waitForTimeout(3000);
  await box(e).fill(TAG + " unread check"); await box(e).press("Enter"); await e.waitForTimeout(4000);
  const unreadTxt = await a.getByRole("button", { name: "Open Team Chat" }).innerText().catch(() => "");
  ok("U4", "Admin's chat button shows a new-message badge", /\d|new/i.test(unreadTxt), unreadTxt.replace(/\s+/g, " "));

  // Admin's own timer
  await a.getByRole("button", { name: "Start Timer" }).first().click(); await a.waitForTimeout(1500);
  const c = a.getByRole("button", { name: /Share|Allow|Continue|Start/ }).last(); if (await c.isVisible().catch(() => false)) { await c.click(); await a.waitForTimeout(3000); }
  ok("U5", "Admin starts the timer", (await a.locator("body").innerText()).includes("Stop"));
  await a.waitForTimeout(3000);
  await a.getByRole("button", { name: /Stop/ }).first().click(); await a.waitForTimeout(1500);
  const cs = a.getByRole("button", { name: /Stop|Confirm|Yes/ }).last(); if (await cs.isVisible().catch(() => false)) await cs.click().catch(() => {});
  await a.waitForTimeout(2500);
  ok("U6", "Admin stops the timer", !(await a.locator("body").innerText()).includes("Stop ("));
  ok("U7", "No page errors", errs.length === 0, errs.slice(0, 3).join(" | "));
  console.log("\nCHAT UI " + res.filter(Boolean).length + "/" + res.length + " passed");
  await b.close();
})().catch((x) => { console.error("CRASH", x); process.exit(1); });
