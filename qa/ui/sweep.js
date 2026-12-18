// Full page sweep: every page x role x viewport. Reports errors, failed requests, overflow, clipped text, and modal fit.
const { chromium } = require("D:/el/frontend/node_modules/playwright");
const { T } = require("../api/api.js");
const fs = require("fs");
const B = "http://localhost:3100", OUT = __dirname + "/../results/sweep/";
fs.mkdirSync(OUT, { recursive: true });
const PAGES = ["/dashboard", "/projects", "/clients", "/employees", "/calendar", "/time-sheet", "/screenshot", "/invoices", "/proposals", "/mail", "/office-timings", "/settings"];
// SWEEP_VIEWS=all: the ten sizes of the full audit; otherwise desktop, tablet and phone
const VIEWS = process.env.SWEEP_VIEWS === "all"
  ? [[320, 568, "phone"], [375, 667, "phone"], [390, 844, "phone"], [430, 932, "phone"], [768, 1024, "tab"], [1024, 768, "tab"], [1280, 720, "desk"], [1366, 768, "desk"], [1440, 900, "desk"], [1920, 1080, "desk"]].map(([w, h, k]) => [w, h, `${k}${w}`])
  : [[1366, 900, "desk"], [768, 1024, "tab"], [375, 800, "phone"]];
const ONLY = process.argv[2];

const checks = () => {
  const vw = document.documentElement.clientWidth, out = [];
  if (document.documentElement.scrollWidth > vw + 1) out.push("PAGE WIDER THAN SCREEN " + document.documentElement.scrollWidth + ">" + vw);
  const desc = (el) => (el.tagName.toLowerCase() + (el.getAttribute("data-testid") ? "[" + el.getAttribute("data-testid") + "]" : "") + " '" + (el.innerText || el.getAttribute("aria-label") || el.getAttribute("placeholder") || "").trim().slice(0, 40).replace(/\s+/g, " ") + "'");
  const inScroller = (el) => { for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) { const s = getComputedStyle(p); if (/(auto|scroll|hidden)/.test(s.overflowX)) return p; } return null; };
  for (const el of document.querySelectorAll("body *")) {
    const s = getComputedStyle(el); if (s.display === "none" || s.visibility === "hidden") continue;
    const r = el.getBoundingClientRect(); if (!r.width || !r.height) continue;
    if ((r.right > vw + 1 || r.left < -1) && !inScroller(el) && s.position !== "fixed") out.push("OFF SCREEN " + desc(el) + " " + Math.round(r.left) + ".." + Math.round(r.right));
    // text cut off without an ellipsis
    const leaf = el.children.length === 0 && (el.innerText || "").trim().length > 0;
    if (leaf && el.scrollWidth > el.clientWidth + 2 && s.overflowX === "hidden" && s.textOverflow !== "ellipsis") out.push("TEXT CUT " + desc(el));
    // buttons/inputs that overlap neighbours are hard to detect generically; check text overflowing its button
    if ((el.tagName === "BUTTON" || el.tagName === "A") && el.scrollWidth > el.clientWidth + 2 && s.overflowX !== "visible" && s.textOverflow !== "ellipsis") out.push("BUTTON TEXT CUT " + desc(el));
  }
  return [...new Set(out)].slice(0, 15);
};

(async () => {
  let b; for (const o of [{ channel: "chrome" }, { channel: "msedge" }]) { try { b = await chromium.launch(o); break; } catch {} }
  const report = [];
  for (const who of ["admin", "emp"]) for (const [w, h, vn] of VIEWS) {
    const c = await b.newContext({ viewport: { width: w, height: h } });
    await c.addCookies([{ name: "ch_session", value: T[who], url: B }]);
    const pg = await c.newPage();
    pg.on("dialog", (d) => d.accept().catch(() => {}));
    let errs = [];
    pg.on("pageerror", (e) => errs.push("PAGEERR " + e.message.slice(0, 160)));
    pg.on("console", (m) => m.type() === "error" && errs.push("CONSOLE " + m.text().slice(0, 160)));
    pg.on("response", (r) => { if (r.status() >= 400 && r.url().startsWith(B)) errs.push("HTTP " + r.status() + " " + r.request().method() + " " + r.url().replace(B, "")); });
    for (const p of PAGES) {
      if (ONLY && !p.includes(ONLY)) continue;
      errs = [];
      await pg.goto(B + p, { waitUntil: "domcontentloaded" }).catch((e) => errs.push("GOTO " + e.message));
      await pg.waitForLoadState("networkidle", { timeout: 8000 }).catch(() => {});
      await pg.waitForTimeout(800);
      const landed = pg.url().replace(B, "");
      const issues = await pg.evaluate(checks);
      if (/^(phone|desk)/.test(vn)) await pg.screenshot({ path: OUT + who + "-" + vn + p.replace(/\//g, "_") + ".png", fullPage: true });
      // open each "New / Add / Create" button and check the modal fits
      const btns = await pg.getByRole("button", { name: /^(\+\s*)?(New|Add|Create|Log|Upload|Schedule)\b/i }).all();
      const modal = [];
      for (const bt of btns.slice(0, 4)) {
        const name = (await bt.innerText().catch(() => "")).trim();
        if (!(await bt.isVisible().catch(() => false))) continue;
        await bt.click({ timeout: 3000 }).catch(() => {}); await pg.waitForTimeout(600);
        const m = pg.locator(".modal-backdrop").last();
        if (await m.count() && await m.isVisible()) {
          const mi = await pg.evaluate(checks);
          const box = await m.locator(":scope > *").first().boundingBox();
          if (box && (box.x < 0 || box.x + box.width > w + 1)) mi.push("MODAL WIDER THAN SCREEN");
          if (mi.length) modal.push("[" + name + "] " + mi.join(" ; "));
          if (vn === "phone") await pg.screenshot({ path: OUT + who + "-phone-modal" + p.replace(/\//g, "_") + "-" + name.replace(/\W+/g, "") + ".png" });
          await pg.keyboard.press("Escape"); await pg.waitForTimeout(300);
          if (await m.isVisible().catch(() => false)) { const x = m.getByRole("button", { name: /cancel|close/i }).first(); await x.click({ timeout: 1500 }).catch(() => {}); await pg.waitForTimeout(300); }
          if (await m.isVisible().catch(() => false)) { await pg.goto(B + p); await pg.waitForTimeout(800); }
        }
      }
      const all = [...issues, ...modal, ...errs];
      const line = who + " " + vn + " " + p + (landed !== p ? " -> " + landed : "") + (all.length ? "\n    " + all.join("\n    ") : "  OK");
      console.log(line); report.push(line);
    }
    await c.close();
  }
  fs.writeFileSync(OUT + "report.txt", report.join("\n"));
  await b.close();
})().catch((x) => { console.error("CRASH", x); process.exit(1); });
