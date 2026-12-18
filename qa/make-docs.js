// Builds the result-driven QA documents in qa/docs from the latest run logs in qa/results:
//   QA_TEST_CASES.md    one row per executed check (ID, module, feature, role, preconditions, steps, expected, actual,
//                       status, evidence)
//   REGRESSION_REPORT.md  totals per suite and browser
//   RESPONSIVE_AUDIT.md   page x screen size x role matrix from the sweep, plus the client-facing pages
//   stats.json          the numbers used in FINAL_QA_REPORT.md
// Usage: node qa/make-docs.js   (run after qa/run-api.sh and qa/run-ui.sh; Firefox logs are read from results/firefox/)
const fs = require("fs"), path = require("path");
const R = path.join(__dirname, "results"), D = path.join(__dirname, "docs");
fs.mkdirSync(D, { recursive: true });

const MODULE = {
  login: "Authentication", switch: "Authentication", security: "Security", audit: "Forms and security",
  active: "Clients and projects", subtask: "Projects and tasks", team: "Projects and tasks", access: "Permissions",
  calaccess: "Calendar", calaccess2: "Calendar", meeting: "Calendar", timer: "Timer", links: "Client links",
  features: "Chat, portal, meetings, proposals, invoices", chatperf: "Chat", socketconv: "Chat", chatfull: "Chat",
  gaps: "Invoices, reports, settings, time", slowdb: "Invoices and proposals", crud: "All modules (CRUD)",
  "ui-e2e_admin": "Admin workflows", "ui-e2e_emp": "Employee workflows", "ui-e2e_proposal": "Proposals", "ui-calui3": "Calendar",
  "ui-switchui": "Authentication", "ui-chatui": "Chat", "ui-subui": "Projects and tasks", "ui-timerui": "Timer",
  "ui-deviceui": "Timer", "ui-addclientui": "Projects and clients", "ui-dateui": "Date fields", "ui-caltimeui": "Calendar",
  "ui-timesummaryui": "Time Sheet", "ui-mailui": "Mail and reports", "ui-docui": "Invoices and proposals",
  "ui-optionsui": "Invoices and proposals", "ui-authui": "Authentication", "ui-formsui": "Forms", "ui-publicui": "Client pages",
  "ui-dashui": "Dashboard", "ui-xssui": "Security", "ui-sweep": "Responsive",
};
const PRE = (suite) =>
  suite.startsWith("ui-") ? "Fresh copy of the database (el_app_qa); production build on :3100; chat server on :5101; browser signed in with a test session"
  : "Fresh copy of the database (el_app_qa); production build on :3100; requests sent with signed test sessions";
const roleOf = (t) =>
  /signed[- ]out|not signed|without a session|forged|tampered/i.test(t) ? "Signed out"
  : /another (account|company)|other company|beta/i.test(t) ? "Other company"
  : /\bclient (link|portal)|portal|wrong or guessed|client's view|client sees|client signs|client declines/i.test(t) ? "Client link"
  : /^emp\b|\b(employee|emp|colleague)\b/i.test(t) && /\badmin\b/i.test(t) ? "Admin + Employee"
  : /^emp\b|\b(employee|emp|colleague)\b/i.test(t) ? "Employee"
  : /\badmin\b/i.test(t) ? "Admin" : "Admin";
const srcFor = (suite) => {
  for (const f of [`api/${suite}.test.js`, `ui/${suite.replace(/^ui-/, "")}.js`]) if (fs.existsSync(path.join(__dirname, f))) return f;
  return null;
};

function readRuns(dir, browser) {
  if (!fs.existsSync(dir)) return { rows: [], totals: [] };
  const rows = [], totals = [];
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".log")).sort()) {
    const suite = f.replace(/\.log$/, ""), src = srcFor(suite);
    const code = src ? fs.readFileSync(path.join(__dirname, src), "utf8").split(/\r?\n/) : [];
    let pass = 0, fail = 0;
    for (const line of fs.readFileSync(path.join(dir, f), "utf8").split(/\r?\n/)) {
      let m = line.match(/^(PASS|FAIL) \[([^\]]+)\] (.*?)(?: -> (.*))?$/), status, id, name, detail;
      if (m) [, status, id, name, detail] = m;
      else if ((m = line.match(/^(admin|emp) ((?:desk|tab|phone)\d*) (\S+)(.*?)\s+(OK|BAD|FAIL)$/))) {
        status = m[5] === "OK" ? "PASS" : "FAIL"; id = `${m[1]}-${m[2]}-${m[3]}`;
        name = `${m[1] === "admin" ? "Admin" : "Employee"} opens ${m[3]} at ${m[2].replace(/\D+/, "") || m[2]} px${m[4]}: loads, no errors, nothing off screen, its forms fit`;
      } else if (/^(CRASH|FAIL \[CRASH\])/.test(line)) { status = "FAIL"; id = "CRASH"; name = "Suite stopped early"; detail = line.slice(0, 200); }
      else continue;
      status === "PASS" ? pass++ : fail++;
      const at = code.findIndex((l) => l.includes(`'${id}'`) || l.includes(`"${id}`) || l.includes("`" + id) || l.includes(`"${id.split(" ")[0]}`));
      rows.push({
        browser, suite, id, module: MODULE[suite] || suite, name: name.replace(/\|/g, "/"), role: roleOf(name + " " + id), status,
        detail: (detail || "").replace(/\|/g, "/").replace(/\s+/g, " ").slice(0, 200),
        where: src ? `qa/${src}${at >= 0 ? ":" + (at + 1) : ""}` : "",
        evidence: `qa/results/${browser === "Firefox" ? "firefox/" : ""}${f}`,
      });
    }
    totals.push({ browser, suite, pass, fail });
  }
  return { rows, totals };
}

const chrome = readRuns(R, "Chrome"), firefox = readRuns(path.join(R, "firefox"), "Firefox");
const rows = [...chrome.rows, ...firefox.rows], totals = [...chrome.totals, ...firefox.totals];
const passed = rows.filter((r) => r.status === "PASS").length, failed = rows.length - passed;
const stamp = new Date().toISOString().slice(0, 16).replace("T", " ") + " UTC";

// ---- QA_TEST_CASES.md
let md = `# QA test cases\n\nGenerated by \`qa/make-docs.js\` from the run logs (${stamp}). Every row is a check that was **executed**;\n`;
md += `nothing is listed as passed without having run. The **Steps** column links to the line that holds the exact steps,\n`;
md += `inputs and database checks; the check's name is its expected result. **Evidence** is the run log (screenshots of failures\n`;
md += `and of each page are in the folder of the same name under \`qa/results/\`).\n\n`;
md += `**${passed} of ${rows.length} executed checks passed, ${failed} failed.**\n\n`;
md += `| Test ID | Browser | Module | Feature / expected result | Role | Preconditions | Steps | Actual result | Status | Evidence |\n|---|---|---|---|---|---|---|---|---|---|\n`;
for (const r of rows) md += `| ${r.suite}:${r.id} | ${r.browser} | ${r.module} | ${r.name} | ${r.role} | ${PRE(r.suite)} | ${r.where} | ${r.status === "PASS" ? "As expected" : r.detail || "Did not match"} | ${r.status === "PASS" ? "Pass" : "**Fail**"} | ${r.evidence} |\n`;
fs.writeFileSync(path.join(D, "QA_TEST_CASES.md"), md);

// ---- REGRESSION_REPORT.md
let rg = `# Regression report\n\nGenerated by \`qa/make-docs.js\` (${stamp}) from the final run: a fresh copy of the database, a production\n`;
rg += `build of the code with every fix, all API suites, then (on a second fresh copy) all browser suites in Chrome, then\n`;
rg += `the newer browser suites again in Firefox 163.\n\n**${passed} of ${rows.length} checks passed, ${failed} failed.**\n\n`;
rg += `| Browser | Suite | Module | Passed | Failed |\n|---|---|---|---:|---:|\n`;
for (const t of totals) rg += `| ${t.suite.startsWith("ui-") ? t.browser : "API"} | ${t.suite} | ${MODULE[t.suite] || t.suite} | ${t.pass} | ${t.fail} |\n`;
const fails = rows.filter((r) => r.status !== "PASS");
rg += `\n## Failed checks\n\n${fails.length ? fails.map((r) => `- ${r.browser} ${r.suite}:${r.id} ${r.name}: ${r.detail}`).join("\n") : "None."}\n`;
fs.writeFileSync(path.join(D, "REGRESSION_REPORT.md"), rg);

// ---- RESPONSIVE_AUDIT.md
const sweep = rows.filter((r) => r.suite === "ui-sweep");
const sizes = [...new Set(sweep.map((r) => r.id.split("-")[1]))];
const pages = [...new Set(sweep.map((r) => r.id.split("-").slice(2).join("-")))];
let rs = `# Responsive audit\n\nGenerated by \`qa/make-docs.js\` (${stamp}). The sweep opens every staff page as Admin and as Employee at the\n`;
rs += `ten sizes below and fails a page that shows a page error, a failed request, anything wider than the screen or off\n`;
rs += `screen, text cut off without an ellipsis, or a form (opened from its New / Add button) that does not fit.\n`;
rs += `Screenshots: \`qa/results/sweep/\` (phone and desktop sizes) and \`qa/results/public/\`.\n\n`;
rs += `Sizes: 320×568, 375×667, 390×844, 430×932 (phones), 768×1024, 1024×768 (tablets), 1280×720, 1366×768, 1440×900, 1920×1080.\n\n`;
for (const who of ["admin", "emp"]) {
  rs += `## ${who === "admin" ? "Admin" : "Employee"}\n\n| Page | ${sizes.map((s) => s.replace(/\D+/, "")).join(" | ")} |\n|---|${sizes.map(() => "---").join("|")}|\n`;
  for (const pg of pages) {
    rs += `| ${pg} | ${sizes.map((s) => { const r = sweep.find((x) => x.id === `${who}-${s}-${pg}`); return r ? (r.status === "PASS" ? (r.name.includes("->") ? "redirect" : "pass") : "**fail**") : "-"; }).join(" | ")} |\n`;
  }
  rs += "\n";
}
rs += `"redirect": an Employee opening an Admin page is sent to the dashboard (checked as passing behaviour).\n\n`;
rs += `## Client-facing pages and staff previews (all ten sizes, Chrome and Firefox)\n\n| Page | Chrome | Firefox |\n|---|---|---|\n`;
for (const r of chrome.rows.filter((x) => x.suite === "ui-publicui" && x.id !== "PB0")) {
  const ff = firefox.rows.find((x) => x.suite === r.suite && x.id === r.id);
  rs += `| ${r.id.replace("PB ", "")} | ${r.status === "PASS" ? "pass" : "**fail**"} | ${ff ? (ff.status === "PASS" ? "pass" : "**fail**") : "-"} |\n`;
}
rs += `\n## Other screen-size checks\n\n`;
for (const r of rows.filter((x) => /^(ui-mailui|ui-timesummaryui|ui-caltimeui|ui-docui)$/.test(x.suite) && /screen|phone|wide|fit|\d{3,4}\b/i.test(x.name))) rs += `- ${r.browser} ${r.suite}:${r.id} ${r.name}: ${r.status === "PASS" ? "pass" : "**fail**"}\n`;
fs.writeFileSync(path.join(D, "RESPONSIVE_AUDIT.md"), rs);

fs.writeFileSync(path.join(D, "stats.json"), JSON.stringify({ stamp, checks: rows.length, passed, failed, suites: totals.length, chrome: chrome.rows.length, firefox: firefox.rows.length, sweepPages: pages.length, sweepSizes: sizes.length, sweepChecks: sweep.length }, null, 1));
console.log(`docs: ${passed}/${rows.length} passed (${totals.length} suite runs; sweep ${sweep.length} page checks)`);
