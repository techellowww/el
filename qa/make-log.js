// Builds QA_TEST_LOG.md from the latest run logs in qa/results: one row per executed check, with its result,
// failure detail and the source line that holds its exact steps and expected result.
const fs = require("fs"), path = require("path");
const R = path.join(__dirname, "results"), out = path.join(__dirname, "..", "QA_TEST_LOG.md");
const srcFor = (suite) => {
  for (const f of [`api/${suite}.test.js`, `ui/${suite.replace(/^ui-/, "")}.js`]) if (fs.existsSync(path.join(__dirname, f))) return f;
  return null;
};
const roleOf = (t) =>
  /signed[- ]out|not signed|without a session/i.test(t) ? "Signed out"
  : /another (account|company)|other company|beta/i.test(t) ? "Other company"
  : /\bclient (link|portal)|portal|wrong or guessed/i.test(t) ? "Client link"
  : /\b(employee|emp|colleague)\b/i.test(t) && /\badmin\b/i.test(t) ? "Admin + Employee"
  : /\b(employee|emp|colleague)\b/i.test(t) ? "Employee"
  : /\badmin\b/i.test(t) ? "Admin" : "Admin (API)";
const rows = [], totals = [];
const logs = fs.readdirSync(R).filter((f) => f.endsWith(".log")).sort();
for (const f of logs) {
  const suite = f.replace(/\.log$/, "");
  const src = srcFor(suite);
  const code = src ? fs.readFileSync(path.join(__dirname, src), "utf8").split(/\r?\n/) : [];
  let pass = 0, fail = 0;
  for (const line of fs.readFileSync(path.join(R, f), "utf8").split(/\r?\n/)) {
    let m = line.match(/^(PASS|FAIL) \[([^\]]+)\] (.*?)(?: -> (.*))?$/);
    let status, id, name, detail;
    if (m) [, status, id, name, detail] = m;
    else if ((m = line.match(/^(admin|emp) (desk|tab|phone) (\S+)(.*?)\s+(OK|BAD|FAIL)$/))) { status = m[5] === "OK" ? "PASS" : "FAIL"; id = `${m[1]}-${m[2]}-${m[3]}`; name = `${m[1] === "admin" ? "Admin" : "Employee"} opens ${m[3]} on ${m[2]}${m[4]}: loads without errors or overflow`; }
    else continue;
    status === "PASS" ? pass++ : fail++;
    const at = code.findIndex((l) => l.includes(`'${id}'`) || l.includes(`"${id}"`) || l.includes("`" + id));
    rows.push({ suite, id, name: name.replace(/\|/g, "/"), role: roleOf(name + " " + id), status, detail: (detail || "").replace(/\|/g, "/").slice(0, 160), where: src ? `qa/${src}${at >= 0 ? ":" + (at + 1) : ""}` : "" });
  }
  totals.push({ suite, pass, fail });
}
const all = rows.length, ok = rows.filter((r) => r.status === "PASS").length;
let md = `# QA test log\n\nGenerated from the run logs in \`qa/results\` (${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC).\n`;
md += `Every row is a check that was executed. The source line holds the exact steps, the expected result and the database\n`;
md += `checks; the log file in \`qa/results/<suite>.log\` holds the actual output. Screenshots: \`qa/results/<suite>/\`.\n\n`;
md += `**${ok} of ${all} checks passed.**\n\n| Suite | Passed | Failed |\n|---|---:|---:|\n`;
for (const t of totals) md += `| ${t.suite} | ${t.pass} | ${t.fail} |\n`;
md += `\n| Suite | ID | Check (expected result) | Role | Result | Detail on failure | Steps |\n|---|---|---|---|---|---|---|\n`;
for (const r of rows) md += `| ${r.suite} | ${r.id} | ${r.name} | ${r.role} | ${r.status === "PASS" ? "Pass" : "**Fail**"} | ${r.detail} | ${r.where} |\n`;
fs.writeFileSync(out, md);
console.log(`QA_TEST_LOG.md: ${ok}/${all} passed across ${totals.length} suites`);
