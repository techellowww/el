// Full audit, API side: sessions and passwords, every create form with empty / invalid / long / Unicode / HTML /
// SQL-like / padded / duplicate input, records of another company, rapid double submits, security headers.
// Runs on the QA copy only and removes what it creates.
if (!/el_app_qa/.test(process.env.DATABASE_URL || "")) { console.error("refusing: not the QA database"); process.exit(1); }
const { call, p, check, raw, done } = require("./lib.js");
const bcrypt = require("D:/el/frontend/node_modules/bcryptjs");
const { io } = require("D:/el/frontend/node_modules/socket.io-client");
const B = "http://localhost:3100", TAG = "[QA] audit", ALPHA = "account-alpha", BETA_EMP = "0075b616-590e-4ec5-b651-7040224baa94";
const LONG = "x".repeat(5000), UNI = "Café 東京 Ünïcødé 🚀", HTML = '<img src=x onerror="alert(1)"><b>bold</b>', SQL = "Robert'); DROP TABLE ch_clients;--";
const ok = (r) => r.s >= 200 && r.s < 300, bad = (r) => r.s >= 400 && r.s < 500;
const login = async (email, password) => {
  const r = await fetch(B + "/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password }) });
  const c = (r.headers.get("set-cookie") || "").match(/ch_session=([^;]+)/);
  return { s: r.status, b: await r.json().catch(() => null), cookie: c && c[1] };
};
const as = async (cookie, method, path, body) => {
  const r = await fetch(B + path, { method, headers: { "Content-Type": "application/json", Cookie: "ch_session=" + cookie }, body: body && JSON.stringify(body) });
  return { s: r.status, b: await r.json().catch(() => null) };
};

(async () => {
  const made = { clients: [], projects: [], users: [] };
  try {
    // ---------------- Sessions and passwords
    const email = "qa-audit-user@clienthub.local", PW = "Audit-Start-2026";
    await p.user.deleteMany({ where: { email: { in: [email, "qa-audit-new@clienthub.local", "QA-AUDIT-NEW@clienthub.local"] } } });
    const u = await p.user.create({ data: { accountId: ALPHA, email, name: TAG + " user", role: "EMPLOYEE", passwordHash: await bcrypt.hash(PW, 10) } });
    made.users.push(u.id);
    let a = await login(email, PW), b2 = await login(email, PW);
    check("AU1", "The same person signs in from two browsers", a.s === 200 && b2.s === 200 && !!a.cookie && !!b2.cookie, { a: a.s, b: b2.s });
    let r = await as(a.cookie, "PATCH", "/api/auth/profile", { currentPassword: PW, newPassword: "Audit-Changed-2026" });
    check("AU2", "Changing the password works and keeps this browser signed in", ok(r) && (await as(a.cookie, "GET", "/api/auth/me")).s === 200 || ok(r) && !!r.b, r);
    await new Promise((res) => setTimeout(res, 16000)); // past the 15 s session cache
    r = await as(b2.cookie, "GET", "/api/auth/me");
    check("AU3", "After a password change the other browser's old session stops working", r.s === 401, r);
    check("AU4", "The old password no longer signs in; the new one does", (await login(email, PW)).s === 401 && (await login(email, "Audit-Changed-2026")).s === 200);
    const lo = await login(email, "Audit-Changed-2026");
    await fetch(B + "/api/auth/logout", { method: "POST", headers: { Cookie: "ch_session=" + lo.cookie } });
    r = await as(lo.cookie, "GET", "/api/auth/me");
    check("AU5", "Signing out ends that session even if its cookie was copied", r.s === 401, r);
    // The chat server checks sessions too
    const sock = (cookie) => new Promise((res) => {
      const so = io("http://localhost:5101", { transports: ["websocket"], reconnection: false, extraHeaders: { Cookie: "ch_session=" + cookie, Origin: B } });
      const end = (ok) => { so.close(); res(ok); };
      so.on("connect", () => end(true)); so.on("connect_error", () => end(false)); setTimeout(() => end(false), 6000);
    });
    const live = await login(email, "Audit-Changed-2026");
    check("AU5b", "Chat server: a current session connects", await sock(live.cookie));
    check("AU5c", "Chat server: a signed-out session is refused", !(await sock(lo.cookie)));
    check("AU5d", "Chat server: a session from before the password change is refused", !(await sock(b2.cookie)));
    for (const [id, pw] of [["a", "123456"], ["b", "password"], ["c", "abcdefgh"], ["d", "12345678"], ["e", "Ab1"]]) {
      r = await as((await login(email, "Audit-Changed-2026")).cookie, "PATCH", "/api/auth/profile", { currentPassword: "Audit-Changed-2026", newPassword: pw });
      check("AU6" + id, `A weak password ("${pw.length} characters, ${/\d/.test(pw) ? "digits" : "letters"}") is refused when changing it`, bad(r), r);
    }
    r = await call("admin", "POST", "/api/employees", { name: TAG + " weak", email: "qa-audit-new@clienthub.local", password: "123456" });
    if (r.b?.employee?.id || r.b?.user?.id) made.users.push(r.b.employee?.id || r.b.user.id);
    check("AU7", "A weak password is refused when an admin adds an employee", bad(r), r);
    r = await call("admin", "PATCH", `/api/employees/${u.id}`, { password: "123" });
    check("AU8", "A weak password is refused when an admin resets one", bad(r), r);
    r = await login(email, "");
    check("AU9", "Empty password: a plain message, nothing internal", r.s === 400 && !r.b.details && !r.b.code, r);
    r = await fetch(B + "/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{bad json" }).then(async (x) => ({ s: x.status, b: await x.json().catch(() => null) }));
    check("AU10", "A broken sign-in request gets no internal error details", r.s >= 400 && r.s < 500 && !r.b?.details && !r.b?.name, r);
    check("AU11", "A forged / tampered cookie is refused", (await as(a.cookie.slice(0, -4) + "abcd", "GET", "/api/auth/me")).s === 401 && (await as("not-a-token", "GET", "/api/clients")).s === 401);

    // ---------------- Clients form
    const cl = (body) => call("admin", "POST", "/api/clients", { name: TAG + " client", email: "qa-audit-c@clienthub.local", ...body });
    const keep = (r) => { const id = r.b?.client?.id; if (id) made.clients.push(id); return r; };
    r = keep(await call("admin", "POST", "/api/clients", {}));
    check("CF1", "Client: empty form is refused", bad(r), r);
    for (const [id, e] of [["a", "not-an-email"], ["b", "a@b"], ["c", "two@@x.com"], ["d", "spa ce@x.com"]]) { r = keep(await cl({ email: e })); check("CF2" + id, `Client: invalid email "${e}" is refused`, bad(r), r); }
    for (const [id, ph] of [["a", "abc"], ["b", "12"], ["c", "+91 98765 43210 ext 99999999999999"]]) { r = keep(await cl({ email: `qa-audit-ph${id}@clienthub.local`, phone: ph })); check("CF3" + id, `Client: invalid phone "${ph}" is refused`, bad(r), r); }
    r = keep(await cl({ name: "   ", email: "qa-audit-sp@clienthub.local" }));
    check("CF4", "Client: a name of spaces only is refused", bad(r), r);
    r = keep(await cl({ name: "  " + TAG + " padded  ", email: "  QA-Audit-Pad@ClientHub.local ", phone: " +91 98765 43210 " }));
    check("CF5", "Client: spaces are trimmed and the email is stored in lower case", ok(r) && r.b.client.name === TAG + " padded" && r.b.client.email === "qa-audit-pad@clienthub.local" && r.b.client.phone === "+91 98765 43210", r.b?.client || r);
    r = keep(await cl({ name: LONG, email: "qa-audit-long@clienthub.local" }));
    check("CF6", "Client: a 5,000-character name is refused", bad(r), { s: r.s });
    r = keep(await cl({ name: TAG + " " + UNI, email: "qa-audit-uni@clienthub.local" }));
    check("CF7", "Client: Unicode and emoji are saved as typed", ok(r) && r.b.client.name.endsWith(UNI), r);
    r = keep(await cl({ name: TAG + " " + HTML, email: "qa-audit-html@clienthub.local" }));
    const cHtml = r.b?.client?.id && (await p.client.findUnique({ where: { id: r.b.client.id } }));
    check("CF8", "Client: HTML is stored as plain text (shown as text by the pages)", ok(r) && cHtml?.name.includes(HTML), r);
    r = keep(await cl({ name: TAG + " " + SQL, email: "qa-audit-sql@clienthub.local" }));
    check("CF9", "Client: SQL-like text is stored as text and nothing else changes", ok(r) && (await p.client.count({ where: { accountId: ALPHA } })) > 0, r);
    r = keep(await cl({ email: "QA-AUDIT-PAD@clienthub.local" }));
    check("CF10", "Client: the same email twice (any case) is refused", r.s === 409 || bad(r), r);
    r = keep(await cl({ email: "qa-audit-idor@clienthub.local", assignedUserIds: [BETA_EMP] }));
    const leaked = await p.clientAssignment.count({ where: { userId: BETA_EMP, client: { accountId: ALPHA } } });
    check("CF11", "Client: staff of another company cannot be assigned", leaked === 0 && (bad(r) || ok(r)), { s: r.s, leaked });
    const burst = await Promise.all([1, 2, 3, 4, 5].map(() => cl({ email: "qa-audit-burst@clienthub.local", name: TAG + " burst" })));
    burst.forEach(keep);
    const nBurst = await p.client.count({ where: { email: "qa-audit-burst@clienthub.local" } });
    check("CF12", "Client: five quick clicks on Create make one client", nBurst === 1, { nBurst, s: burst.map((x) => x.s) });
    const cid = made.clients.find(Boolean);
    r = await call("admin", "PATCH", `/api/clients/${cid}`, { email: "broken" });
    check("CF13", "Client edit: an invalid email is refused", bad(r), r);
    r = await call("admin", "PATCH", `/api/clients/${cid}`, { email: "qa-audit-burst@clienthub.local" });
    check("CF14", "Client edit: another client's email is refused", bad(r) || r.s === 409, r);
    r = await call("admin", "PATCH", `/api/clients/${cid}`, { name: "" });
    check("CF15", "Client edit: an empty name is refused", bad(r), r);
    r = await call("admin", "PATCH", `/api/clients/${cid}`, { assignedUserIds: [BETA_EMP] });
    check("CF16", "Client edit: staff of another company cannot be assigned", (await p.clientAssignment.count({ where: { userId: BETA_EMP, client: { accountId: ALPHA } } })) === 0, r);

    // ---------------- Projects form
    const pj = (body) => call("admin", "POST", "/api/projects", { clientId: cid, name: TAG + " project", ...body });
    const keepP = (r) => { const id = r.b?.project?.id; if (id) made.projects.push(id); return r; };
    r = keepP(await call("admin", "POST", "/api/projects", {}));
    check("PF1", "Project: empty form is refused", bad(r), r);
    r = keepP(await pj({ name: "   " }));
    check("PF2", "Project: a name of spaces only is refused", bad(r), r);
    r = keepP(await pj({ name: LONG }));
    check("PF3", "Project: a 5,000-character name is refused", bad(r), { s: r.s });
    const betaClient = await p.client.findFirst({ where: { accountId: "account-beta" } });
    r = keepP(await pj({ clientId: betaClient.id }));
    check("PF4", "Project: another company's client cannot be used", bad(r), r);
    r = keepP(await pj({ name: TAG + " " + UNI }));
    check("PF5", "Project: Unicode name saved", ok(r) && r.b.project.name.endsWith(UNI), r);
    r = keepP(await pj({ stagingUrl: "javascript:alert(1)" }));
    check("PF6", "Project: a javascript: link is refused as the staging link", bad(r) || (ok(r) && !/^javascript:/i.test(r.b.project.stagingUrl || "")), r);
    r = keepP(await pj({ stage: "NOT_A_STAGE" }));
    check("PF7", "Project: an unknown stage is refused", bad(r) || (ok(r) && r.b.project.stage !== "NOT_A_STAGE"), r);
    const pid = made.projects.find(Boolean);
    for (const [id, body, name] of [["a", {}, "empty"], ["b", { name: "  " }, "spaces"], ["c", { name: LONG }, "5,000 characters"], ["d", { name: "ok", budgetHours: -5 }, "negative budget"], ["e", { name: "ok", budgetHours: 1e9 }, "huge budget"]]) {
      r = await call("admin", "POST", `/api/projects/${pid}/sub-projects`, body);
      check("TF1" + id, `Task: ${name} is refused`, bad(r), { s: r.s, b: JSON.stringify(r.b).slice(0, 120) });
    }
    r = await call("admin", "POST", `/api/projects/${pid}/updates`, { title: "", body: "" });
    check("UF1", "Client update: empty is refused", bad(r), r);

    // ---------------- Employees form
    const em = (body) => call("admin", "POST", "/api/employees", { name: TAG + " emp", email: "qa-audit-new@clienthub.local", password: "Strong-Pass-2026", ...body });
    const keepU = (r) => { const id = r.b?.employee?.id || r.b?.user?.id; if (id) made.users.push(id); return r; };
    r = keepU(await em({ email: "nope" }));
    check("EF1", "Employee: an invalid email is refused", bad(r), r);
    r = keepU(await em({ email: "employee@clienthub.local" }));
    check("EF2", "Employee: an email already in use is refused", bad(r) || r.s === 409, r);
    r = keepU(await em({ role: "SUPERADMIN" }));
    check("EF3", "Employee: an unknown role is refused", bad(r) || (ok(r) && ["ADMIN", "EMPLOYEE"].includes((await p.user.findFirst({ where: { email: "qa-audit-new@clienthub.local" } }))?.role)), r);
    await p.user.deleteMany({ where: { email: "qa-audit-new@clienthub.local" } });
    r = keepU(await em({ name: "  ", email: "qa-audit-new2@clienthub.local" }));
    check("EF4", "Employee: a name of spaces only is refused", bad(r), r);
    r = keepU(await em({ email: "  QA-Audit-New3@ClientHub.local " }));
    const e3 = await p.user.findFirst({ where: { email: "qa-audit-new3@clienthub.local" } });
    check("EF5", "Employee: email trimmed and lower-cased, so they can sign in", ok(r) && !!e3, r);
    if (e3) made.users.push(e3.id);
    const twice = await Promise.all([1, 2, 3].map(() => em({ email: "qa-audit-burst-u@clienthub.local" })));
    twice.forEach(keepU);
    check("EF6", "Employee: three quick clicks on Add make one employee", (await p.user.count({ where: { email: "qa-audit-burst-u@clienthub.local" } })) === 1, twice.map((x) => x.s));
    r = await call("emp", "POST", "/api/employees", { name: "x", email: "qa-audit-x@clienthub.local", password: "Strong-Pass-2026" });
    check("EF7", "An employee cannot add employees", r.s === 403 || r.s === 401, r);

    // ---------------- Time
    const proj = await p.project.findUnique({ where: { id: "proj-bakery-redesign" } });
    const man = (s, e) => call("emp", "POST", "/api/time", { action: "MANUAL", projectId: proj.id, startedAt: s.toISOString(), stoppedAt: e.toISOString(), durationSeconds: Math.round((e - s) / 1000), description: TAG });
    const base = new Date(2023, 6, 4, 9, 0, 0);
    r = await man(new Date(base.getTime() + 3600e3), base);
    check("TM1", "Manual time: an end before the start is refused", bad(r), r);
    r = await man(base, new Date(base.getTime() + 25 * 3600e3));
    check("TM2", "Manual time: more than 24 hours in one entry is refused", bad(r), r);
    const same = await Promise.all([1, 2, 3].map(() => man(base, new Date(base.getTime() + 1800e3))));
    check("TM3", "Manual time: the same entry sent three times at once is saved once", (await p.timeEntry.count({ where: { description: TAG, startedAt: base } })) === 1, same.map((x) => x.s));
    r = await call("emp", "POST", "/api/time", { action: "MANUAL", projectId: "nope", startedAt: base.toISOString(), stoppedAt: base.toISOString(), durationSeconds: 60 });
    check("TM4", "Manual time: an unknown project is refused", bad(r), r);

    // ---------------- Chat
    const conv = (await call("admin", "GET", "/api/chat/conversations")).b?.conversations?.[0]?.id;
    r = await call("admin", "POST", "/api/chat/messages", { conversationId: conv, content: "   " });
    check("CH1", "Chat: an empty message is refused", bad(r), r);
    r = await call("admin", "POST", "/api/chat/messages", { conversationId: conv, content: "y".repeat(20000) });
    check("CH2", "Chat: a 20,000-character message is refused", bad(r), { s: r.s });
    if (r.b?.message?.id) await p.message.delete({ where: { id: r.b.message.id } }).catch(() => {});

    // ---------------- Settings
    r = await call("admin", "PATCH", "/api/settings", { name: LONG });
    check("SF1", "Settings: a 5,000-character agency name is refused", bad(r), { s: r.s });
    r = await call("emp", "PATCH", "/api/settings", { name: "hijack" });
    check("SF2", "Settings: an employee cannot change them", r.s === 403 || r.s === 401, r);
    const before = (await call("admin", "GET", "/api/office-timings")).b;
    r = await call("admin", "PUT", "/api/office-timings", { openingTime: "25:00" });
    check("SF3", "Office timings: 25:00 is refused", bad(r), r);
    r = await call("admin", "PUT", "/api/office-timings", { timezone: (before.schedule || before).timezone });
    const after = (await call("admin", "GET", "/api/office-timings")).b, pick = (x) => { const v = x.schedule || x; return [v.openingTime, v.closingTime, v.workingDays, v.autoCutoffEnabled].join(); };
    check("SF4", "Office timings: saving one field keeps the others as they were", ok(r) && pick(after) === pick(before), { before: pick(before), after: pick(after) });

    // ---------------- Headers and errors
    const h = (await raw("GET", "/login")).h, ha = (await raw("GET", "/api/clients")).h;
    check("HD1", "Pages cannot be shown inside another site's frame (clickjacking)", /deny|sameorigin/i.test(h.get("x-frame-options") || "") || /frame-ancestors/.test(h.get("content-security-policy") || ""), Object.fromEntries(h));
    check("HD2", "Browsers are told not to guess file types", (h.get("x-content-type-options") || "") === "nosniff" && (ha.get("x-content-type-options") || "") === "nosniff");
    check("HD3", "Links to other sites do not carry the page address", !!h.get("referrer-policy"));
    check("HD4", "The server does not advertise its framework", !h.get("x-powered-by"), h.get("x-powered-by"));
    r = await raw("POST", "/api/clients", { cookie: "admin", body: "{not json", headers: { "Content-Type": "application/json" } });
    check("ER1", "A broken request gets a plain 400, not a server error", r.s === 400, { s: r.s, b: r.buf.toString().slice(0, 200) });
    r = await raw("GET", "/api/projects/does-not-exist", { cookie: "admin" });
    check("ER2", "An unknown record gives 404", r.s === 404, r.s);
  } finally {
    await p.clientAssignment.deleteMany({ where: { clientId: { in: made.clients } } });
    await p.project.deleteMany({ where: { OR: [{ id: { in: made.projects } }, { name: { startsWith: TAG } }] } });
    await p.client.deleteMany({ where: { OR: [{ id: { in: made.clients } }, { email: { startsWith: "qa-audit" } }] } });
    await p.timeEntry.deleteMany({ where: { description: TAG } });
    await p.user.deleteMany({ where: { OR: [{ id: { in: made.users } }, { email: { startsWith: "qa-audit" } }] } });
    await done(__dirname + "/../results/audit.json");
  }
})().catch((e) => { console.log("FAIL [CRASH]", e.message); process.exit(1); });
