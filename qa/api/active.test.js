const { call, p, raw, check, done } = require("./lib.js");
const { io } = require("D:/el/frontend/node_modules/socket.io-client");
const viaSocket = (who) => new Promise(async (resolve, reject) => {
  const tok = (await raw("GET", "/api/chat/socket-token", { cookie: who })).b.token;
  const s = io("http://localhost:5101", { auth: { token: tok }, transports: ["websocket"], extraHeaders: { Origin: "http://localhost:3100" } });
  const t = setTimeout(() => { s.close(); reject(new Error("timeout")); }, 8000);
  const end = (d) => { clearTimeout(t); s.close(); resolve(d.conversations || d); };
  s.on("connect", () => s.emit("get_conversations", end));
  s.on("conversations_list", end);
});
(async () => {
  if ((await p.$queryRawUnsafe("select current_database() d"))[0].d !== "el_app_qa") throw new Error("wrong db");
  const C = "client-bright-bakery", P = "proj-bakery-redesign", P2 = "proj-bakery-portal";
  const set = (kind, id, isActive, who = "admin") => call(who, "PATCH", `/api/${kind}/${id}`, { isActive });
  const has = async (who, url, key, id) => (await call(who, "GET", url)).b[key].some((x) => x.id === id);
  const start = (who, id) => call(who, "POST", "/api/time", { action: "START", projectId: id, screenShared: true, deviceId: "d" });

  let r = await set("projects", P, false, "emp");
  check("A1", "Employee cannot change a project's status", r.s === 403, r);
  r = await set("clients", C, false, "emp");
  check("A2", "Employee cannot change a client's status", r.s === 403, r);

  // inactive project
  r = await set("projects", P, false);
  check("A3", "Admin marks a project inactive; nothing else changes", r.s === 200 && r.b.project.isActive === false && r.b.project.clientId === C, r);
  check("A4", "Hidden from the normal project list for both roles", !(await has("admin", "/api/projects", "projects", P)) && !(await has("emp", "/api/projects", "projects", P)));
  check("A5", "Projects page: Admin still sees it, Employee does not", (await has("admin", "/api/projects?include=inactive", "projects", P)) && !(await has("emp", "/api/projects?include=inactive", "projects", P)));
  check("A6", "The client's other project is not affected", await has("emp", "/api/projects", "projects", P2));
  r = await start("emp", P);
  check("A7", "Timer cannot start on an inactive project", r.s === 400, r);
  r = await call("admin", "POST", "/api/time", { action: "MANUAL", projectId: P, durationSeconds: 60, startedAt: "2026-10-06T01:00:00Z" });
  check("A8", "Manual time is refused too", r.s === 400, r);
  check("A9", "Employee cannot open it by address", (await call("emp", "GET", "/api/projects/" + P)).s === 404);
  for (const who of ["admin", "emp"]) {
    const http = (await call(who, "GET", "/api/chat/conversations")).b.conversations, sock = await viaSocket(who);
    check("A10-" + who, `Project chat hidden (${who}, page and live chat server)`, !http.some((c) => c.id === P) && !sock.some((c) => c.id === P) && sock.some((c) => c.id === P2));
  }
  r = await call("admin", "GET", "/api/clients");
  check("A11", "Client's project list counts active projects only", !r.b.clients.find((c) => c.id === C).projects.some((x) => x.id === P));
  r = await call("admin", "GET", "/api/time?allDates=true");
  check("A12", "Past time entries are kept in the Time Sheet", r.b.entries.some((e) => e.projectId === P));
  await set("projects", P, true);
  check("A13", "Marked active again: back in the list", await has("emp", "/api/projects", "projects", P));

  // inactive client
  const before = await p.clientAssignment.count({ where: { clientId: C } });
  const portal = (await call("admin", "POST", "/api/clients", { name: "QA portal", email: "qa-portal2@clienthub.local" })).b;
  const token = JSON.stringify(portal).match(/\/portal\/([A-Za-z0-9_-]+)/)[1];
  check("A14", "Portal works while the client is active", (await call(null, "GET", "/api/portal/" + token)).s === 200);
  await set("clients", portal.client.id, false);
  check("A15", "Portal is closed while the client is inactive", (await call(null, "GET", "/api/portal/" + token)).s === 404);

  await set("clients", C, false);
  check("A16", "Inactive client hidden from lists, with its projects", !(await has("admin", "/api/clients", "clients", C)) && !(await has("emp", "/api/clients", "clients", C)) && !(await has("admin", "/api/projects", "projects", P2)) && !(await has("emp", "/api/projects", "projects", P2)));
  check("A17", "Clients page: Admin still sees it, Employee does not", (await has("admin", "/api/clients?include=inactive", "clients", C)) && !(await has("emp", "/api/clients?include=inactive", "clients", C)));
  check("A18", "Employee cannot open it by address", (await call("emp", "GET", "/api/clients/" + C)).s === 404);
  r = (await call("admin", "GET", "/api/employees")).b;
  check("A19", "Not shown on the Employees page", !r.clients.some((c) => c.id === C) && !r.employees.some((e) => e.assignedClients.some((c) => c.id === C)));
  const emp = r.employees.find((e) => e.id === "user-employee-alpha");
  await call("admin", "PATCH", "/api/employees/" + emp.id, { name: emp.name, assignedClientIds: emp.assignedClients.map((c) => c.id) });
  check("A20", "Saving an employee keeps the hidden assignment", (await p.clientAssignment.count({ where: { clientId: C } })) === before);
  r = await viaSocket("admin");
  const http = (await call("admin", "GET", "/api/chat/conversations")).b.conversations;
  check("A21", "Client chat hidden", ![...r, ...http].some((c) => c.id === C || c.id === P2));
  r = (await call("admin", "GET", "/api/invoices")).b.invoices;
  check("A22", "Invoices stay in the Invoices page", r.some((i) => i.client.id === C && i.client.isActive === false));
  await call("admin", "PATCH", "/api/clients/" + C, { isActive: true });
  check("A23", "Active again: everything is back for the Employee", (await has("emp", "/api/clients", "clients", C)) && (await has("emp", "/api/projects", "projects", P2)));
  await done(__dirname + "/../results/active.results.json");
  process.exit(0);
})().catch((e) => { console.error("CRASH", e); process.exit(1); });
