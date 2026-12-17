// A distant database (every query 450 ms late) must not break sending an invoice or proposal, and the AI draft
// must use the AI's answer, or say when it had to use the template. Starts its own app on port 3101.
if (!/el_app_qa/.test(process.env.DATABASE_URL || "")) { console.error("refusing: not the QA database"); process.exit(1); }
const net = require("net"), http = require("http"), { spawn } = require("child_process");
const { T, p, check, done, sleep } = require("./lib.js");
const B = "http://localhost:3101", DELAY = 450;
const db = new URL(process.env.DATABASE_URL);
let delay = 0, ai = { status: 200, stop: "end_turn", text: "```html\n<h3>Executive Summary</h3><p>Written by the AI.</p>\n```" }, aiBody = null, aiCalls = 0;
const proxy = net.createServer((c) => {
  const s = net.connect(+(db.port || 5432), db.hostname); s.setNoDelay(true); c.setNoDelay(true);
  c.on("data", (d) => setTimeout(() => s.writable && s.write(d), delay)); s.on("data", (d) => c.writable && c.write(d));
  for (const [a, b] of [[c, s], [s, c]]) { a.on("error", () => b.destroy()); a.on("close", () => b.destroy()); }
});
const mock = http.createServer((q, r) => { let t = ""; q.on("data", (d) => (t += d)); q.on("end", () => {
  aiCalls++; aiBody = JSON.parse(t || "{}"); r.writeHead(ai.status, { "content-type": "application/json" });
  r.end(JSON.stringify(ai.status === 200 ? { id: "m", type: "message", role: "assistant", model: aiBody.model, stop_reason: ai.stop, content: [{ type: "thinking", thinking: "", signature: "x" }, { type: "text", text: ai.text }], usage: { input_tokens: 100, output_tokens: 23 } } : { type: "error", error: { type: "api_error", message: "down" } }));
}); });
const call = async (method, path, body) => { const t0 = Date.now(); const r = await fetch(B + path, { method, headers: { "Content-Type": "application/json", Cookie: "ch_session=" + T.admin }, body: body && JSON.stringify(body) }); return { s: r.status, b: await r.json().catch(() => null), ms: Date.now() - t0 }; };
(async () => {
  await new Promise((r) => proxy.listen(5498, r)); await new Promise((r) => mock.listen(5199, r));
  const slow = new URL(db.href); slow.hostname = "127.0.0.1"; slow.port = "5498";
  const app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", "3101"], { cwd: __dirname + "/../../frontend", stdio: "ignore", env: { ...process.env, DATABASE_URL: slow.href, ANTHROPIC_API_KEY: "qa-fake", ANTHROPIC_BASE_URL: "http://127.0.0.1:5199" } });
  const ids = { inv: [], prop: [] }, C = "client-bright-bakery", P = "proj-bakery-redesign";
  try {
    for (let i = 0; i < 40; i++) { if (await fetch(B + "/login").then((r) => r.ok).catch(() => false)) break; await sleep(500); }
    const proj = await p.project.findUnique({ where: { id: P } });
    const te = []; for (let i = 0; i < 15; i++) te.push(await p.timeEntry.create({ data: { accountId: proj.accountId, userId: "user-employee-alpha", projectId: P, clientId: proj.clientId, description: "[QA] slow", startedAt: new Date(2024, 3, 1, 9 + (i % 8), i), stoppedAt: new Date(2024, 3, 1, 9 + (i % 8), i + 1), durationSeconds: 972 } }));
    const mk = (entry) => call("POST", "/api/invoices", { clientId: C, projectId: P, items: entry.map((e) => ({ description: "[QA] slow", quantity: 0.27, unitPriceCents: 9500, timeEntryId: e.id })) });
    const a = (await mk(te)).b.invoice; ids.inv.push(a.id);
    await call("GET", "/api/invoices"); delay = DELAY;
    let r = await call("PATCH", `/api/invoices/${a.id}`, { action: "SEND" });
    console.log("   send took", r.ms, "ms");
    check("SD1", "An invoice with 15 time entries sends over a slow database", r.s === 200 && /^INV-\d+$/.test(r.b.invoice.invoiceNumberDisplay) && r.ms > 5000, r);
    const locked = await p.timeEntry.count({ where: { invoiceId: a.id, isLocked: true } });
    check("SD2", "All its time is locked to it and one email is queued", locked === 15 && (await p.notification.count({ where: { type: "INVOICE_SENT", subject: { contains: r.b?.invoice?.invoiceNumberDisplay || "none" } } })) === 1, locked);
    r = await call("PATCH", `/api/invoices/${a.id}`, { action: "PAY" });
    check("SD3", "Mark paid works over a slow database", r.s === 200 && r.b.invoice.status === "PAID", r);
    r = await call("POST", "/api/proposals", { clientId: C, title: "[QA] slow", contentHtml: "<p>x</p>" }); const pr = r.b.proposal; ids.prop.push(pr.id);
    r = await call("PATCH", `/api/proposals/${pr.id}`, { action: "SEND", ownerReviewed: true });
    check("SD4", "A proposal sends over a slow database", r.s === 200 && r.b.proposal.status === "SENT", r);
    delay = 0;
    // Two sends of one draft, and an edit at the same moment
    const b1 = (await mk([])).b, b2 = (await call("POST", "/api/invoices", { clientId: C, items: [{ description: "[QA] twice", quantity: 1, unitPriceCents: 100 }] })).b.invoice; ids.inv.push(b2.id);
    check("SD5", "An invoice without lines is refused", !!b1.error, b1);
    const both = await Promise.all([1, 2].map(() => call("PATCH", `/api/invoices/${b2.id}`, { action: "SEND" })));
    const nums = new Set(both.map((x) => x.b?.invoice?.invoiceNumber));
    check("SD6", "Two sends of one draft give it one number", nums.size === 1 && !nums.has(undefined), both.map((x) => x.b));
    // AI
    const draft = () => call("POST", "/api/proposals", { mode: "AI_DRAFT", clientId: C, projectDescription: "Mobile app using React", pricingItems: [{ name: "Design", priceCents: 150050 }] });
    r = await draft();
    check("SD7", "The AI's text is used, without code fences, followed by the price table", r.s === 200 && r.b.source === "ai" && r.b.contentHtml.includes("<p>Written by the AI.</p>") && !r.b.contentHtml.includes("```") && r.b.contentHtml.includes("$1,500.50"), r);
    check("SD8", "The request names a current model and the job", aiBody.model === "claude-opus-5-5" && JSON.stringify(aiBody.messages).includes("Mobile app using React"), aiBody);
    ai.stop = "max_tokens"; r = await draft();
    check("SD9", "A cut-off AI answer is replaced by the template, and said so", r.s === 200 && r.b.source === "template_ai_failed" && /Executive Summary/.test(r.b.contentHtml) && !/Written by the AI/.test(r.b.contentHtml), r);
    ai = { status: 500 }; aiCalls = 0; r = await draft();
    check("SD10", "An AI failure still returns a draft, after one call", r.s === 200 && r.b.source === "template_ai_failed" && aiCalls === 1, { r, aiCalls });
  } finally {
    app.kill(); delay = 0;
    await p.timeEntry.deleteMany({ where: { description: "[QA] slow" } });
    await p.payment.deleteMany({ where: { invoiceId: { in: ids.inv } } }); await p.invoice.deleteMany({ where: { id: { in: ids.inv } } }); await p.proposal.deleteMany({ where: { id: { in: ids.prop } } });
    await done(__dirname + "/../results/slowdb.json"); process.exit(0);
  }
})().catch((e) => { console.log("FAIL [CRASH]", e.message); process.exit(1); });
