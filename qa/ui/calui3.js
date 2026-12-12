// Full browser flow for calendar access, both roles, desktop and phone.
const { chromium } = require("D:/el/frontend/node_modules/playwright");
const { T, call } = require("../api/api.js");
const fs = require("fs");
const B = "http://localhost:3100", OUT = __dirname + "/../results/calui3/"; fs.mkdirSync(OUT, { recursive: true });
const EMP = "user-employee-alpha";
const res = []; const ok = (id, name, pass, extra = "") => { res.push(pass); console.log((pass ? "PASS" : "FAIL") + " [" + id + "] " + name + (extra ? " -> " + extra : "")); };
(async () => {
  const b = await chromium.launch({ channel: "chrome" });
  const errs = [];
  const open = async (who, w = 1300, h = 900) => {
    const c = await b.newContext({ viewport: { width: w, height: h } }); await c.addCookies([{ name: "ch_session", value: T[who], url: B }]);
    const pg = await c.newPage(); pg.on("dialog", (d) => d.accept().catch(() => {}));
    pg.on("pageerror", (e) => errs.push(who + " PAGEERR " + e.message)); pg.on("console", (m) => m.type() === "error" && !/403|Failed to load resource/.test(m.text()) && errs.push(who + " CONSOLE " + m.text().slice(0, 120)));
    return pg;
  };
  const modal = (pg) => pg.locator("div.fixed.inset-0").last();
  const modalE = (pg) => pg.locator(".modal-backdrop").last();
  const fillMeeting = async (pg, title) => {
    const m = modal(pg);
    await m.locator("input[type=text]").first().fill(title);
    const projSel = m.locator("select", { has: pg.locator("option", { hasText: /Select Project|None \/ General/ }) }).first();
    await projSel.selectOption({ index: 1 }); await pg.waitForTimeout(300);
    const d = new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10);
    await m.locator("input[type=date]").nth(0).fill(d); await m.locator("input[type=date]").nth(1).fill(d);
  };
  await call("admin", "PATCH", `/api/employees/${EMP}`, { canManageCalendar: false });

  // A. Admin: checkbox in forms
  const a = await open("admin");
  await a.goto(B + "/employees"); await a.waitForTimeout(2500);
  const alexCard = () => a.locator("div", { has: a.getByText("employee@clienthub.local") }).filter({ hasText: "Edit & Assign" }).last();
  ok("U1", "Alex card has no Calendar badge at first", (await alexCard().getByText("Calendar", { exact: true }).count()) === 0);
  const adminCard = a.locator("div", { has: a.getByText("admin@clienthub.local") }).filter({ hasText: "Edit & Assign" }).last();
  ok("U2", "Admin cards show no Calendar badge (admins always have it)", (await adminCard.getByText("Calendar", { exact: true }).count()) === 0);
  await adminCard.getByRole("button", { name: /Edit & Assign/ }).click(); await a.waitForTimeout(500);
  let cb = a.getByTestId("calendar-access");
  ok("U3", "Editing an admin: box ticked and locked", (await cb.isChecked()) && (await cb.isDisabled()));
  await a.getByRole("button", { name: "Cancel" }).last().click(); await a.waitForTimeout(300);

  // B. Employee without access
  const e = await open("emp");
  await e.goto(B + "/calendar"); await e.waitForTimeout(2500);
  ok("U4", "Employee without access: no New Meeting button", (await e.getByRole("button", { name: /New Meeting/ }).count()) === 0);
  ok("U5", "Employee without access: explanation shown", (await e.locator("h1 + p").innerText()).includes("Ask an admin for calendar access"));
  ok("U6", "Employee without access: no edit/delete icons", (await e.getByTitle(/Edit event|Remove event/).count()) === 0);
  await e.getByRole("button", { name: /Show past/ }).click().catch(() => {}); await e.waitForTimeout(500);
  ok("U7", "Employee without access still sees meetings (past list)", (await e.getByText("Project Check-in", { exact: false }).count()) > 0);
  await e.getByRole("button", { name: /Show upcoming|Hide past|Upcoming/ }).click().catch(() => {});

  // C. Admin gives access in the Edit form
  await alexCard().getByRole("button", { name: /Edit & Assign/ }).click(); await a.waitForTimeout(500);
  cb = a.getByTestId("calendar-access");
  ok("U8", "Alex edit form: box unticked", !(await cb.isChecked()));
  await cb.check(); await modalE(a).getByRole("button", { name: /Save|Update/ }).last().click(); await a.waitForTimeout(2000);
  ok("U9", "Alex card shows the Calendar badge after saving", (await alexCard().getByText("Calendar", { exact: true }).count()) === 1);
  await a.screenshot({ path: OUT + "admin-employees.png" });

  const st = new Date(Date.now() + 6 * 864e5);
  await call("admin", "POST", "/api/events", { title: "[QA] Admin review", startTime: st.toISOString(), endTime: new Date(st.getTime() + 3600000).toISOString(), projectId: "proj-bakery-redesign", selectedEmployeeIds: [EMP] });
  // D. Employee reloads: can create, edit and delete own meeting
  await e.reload(); await e.waitForTimeout(2500);
  ok("U10", "After reload the employee sees New Meeting", (await e.getByRole("button", { name: /New Meeting/ }).count()) === 1);
  ok("U13", "Admin meeting shows for the employee without edit/delete icons", (await e.getByText("[QA] Admin review").count()) > 0 && (await e.locator("div.rounded-2xl", { has: e.locator("h3, h4", { hasText: "[QA] Admin review" }) }).last().getByTitle(/Edit event|Remove event/).count()) === 0);
  await e.getByRole("button", { name: /New Meeting/ }).click(); await e.waitForTimeout(500);
  await fillMeeting(e, "[QA] Alex planning");
  await modal(e).getByRole("button", { name: /Schedule/ }).click(); await e.waitForTimeout(2500);
  const myCard = e.locator("div.rounded-2xl, div.rounded-card", { has: e.locator("h3, h4", { hasText: "[QA] Alex planning" }) }).last();
  ok("U11", "Employee creates a meeting with the form", (await e.getByText("[QA] Alex planning").count()) > 0);
  ok("U12", "Own meeting has edit and delete icons", (await myCard.getByTitle("Edit event").count()) === 1 && (await myCard.getByTitle("Remove event").count()) === 1);
  const shown = e.locator("div", { has: e.getByText("QA shown", { exact: true }) }).filter({ has: e.locator("svg") }).last();
  
  await myCard.getByTitle("Edit event").click(); await e.waitForTimeout(600);
  const em = e.locator("[role=dialog]").last(); await em.locator("input").first().fill("[QA] Alex planning v2");
  await em.getByRole("button", { name: /Save/ }).last().click(); await e.waitForTimeout(2000);
  ok("U14", "Employee edits their meeting", (await e.getByText("[QA] Alex planning v2").count()) > 0);
  await e.screenshot({ path: OUT + "emp-with-access.png" });

  // E. Access removed while the page is open
  await call("admin", "PATCH", `/api/employees/${EMP}`, { canManageCalendar: false });
  const card2 = e.locator("div.rounded-2xl", { has: e.locator("h3, h4", { hasText: "[QA] Alex planning v2" }) }).last();
  await card2.getByTitle("Remove event").click(); await e.waitForTimeout(1500);
  const toastTxt = await e.locator("body").innerText();
  ok("U15", "Stale page: delete refused with a message", /calendar access/i.test(toastTxt) && (await e.getByText("[QA] Alex planning v2").count()) > 0);
  await e.getByRole("button", { name: /New Meeting/ }).click(); await e.waitForTimeout(500);
  await fillMeeting(e, "[QA] stale create");
  await modal(e).getByRole("button", { name: /Schedule/ }).click(); await e.waitForTimeout(1500);
  ok("U16", "Stale page: create refused with a message in the form", /calendar access/i.test(await modal(e).innerText()));
  await e.screenshot({ path: OUT + "emp-stale.png" });
  await e.reload(); await e.waitForTimeout(2500);
  ok("U17", "After reload the button is gone again", (await e.getByRole("button", { name: /New Meeting/ }).count()) === 0);

  // F. New team member form with the box ticked
  await a.getByRole("button", { name: /Add Team Member/ }).click(); await a.waitForTimeout(500);
  const m = modalE(a);
  ok("U18", "New member form: box unticked by default", !(await a.getByTestId("calendar-access").isChecked()));
  await m.getByPlaceholder("e.g. Sarah Jenkins").fill("QA Cal Browser");
  await m.getByPlaceholder("sarah@agency.com").fill("qa-cal-browser@clienthub.local");
  await m.locator("input[type=password]").fill("Qa-test-pass-123");
  await a.getByTestId("calendar-access").check();
  await m.getByRole("button", { name: "Create Team Member" }).click(); await a.waitForTimeout(2000);
  const nc = a.locator("div", { has: a.getByText("qa-cal-browser@clienthub.local") }).filter({ hasText: "Edit & Assign" }).last();
  ok("U19", "New member saved with the Calendar badge", (await nc.getByText("Calendar", { exact: true }).count()) === 1);

  // G. Phone sizes
  for (const who of ["admin", "emp"]) {
    const ph = await open(who, 375, 800);
    for (const pth of ["/calendar", ...(who === "admin" ? ["/employees"] : [])]) {
      await ph.goto(B + pth); await ph.waitForTimeout(2500);
      const wide = await ph.evaluate(() => document.documentElement.scrollWidth > innerWidth);
      ok("U20-" + who + pth, "Phone " + who + " " + pth + " fits the screen", !wide);
      await ph.screenshot({ path: OUT + who + "-phone" + pth.replace("/", "_") + ".png", fullPage: true });
    }
  }
  ok("U21", "No page errors", errs.length === 0, errs.slice(0, 5).join(" | "));
  console.log("\n" + res.filter(Boolean).length + "/" + res.length + " passed");
  await b.close();
})().catch((x) => { console.error("CRASH", x); process.exit(1); });
