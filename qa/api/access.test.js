const { call, p, raw, check, done } = require("./lib.js");
const { io } = require("D:/el/frontend/node_modules/socket.io-client");
const socketDo = (who, event, payload) => new Promise(async (resolve, reject) => {
  const tok = (await raw("GET", "/api/chat/socket-token", { cookie: who })).b.token;
  const s = io("http://localhost:5101", { auth: { token: tok }, transports: ["websocket"], extraHeaders: { Origin: "http://localhost:3100" } });
  const t = setTimeout(() => { s.close(); reject(new Error("timeout " + event)); }, 8000);
  const end = (d) => { clearTimeout(t); s.close(); resolve(d); };
  s.on("connect", () => (payload ? s.emit(event, payload, end) : s.emit(event, end)));
});
(async () => {
  if ((await p.$queryRawUnsafe("select current_database() d"))[0].d !== "el_app_qa") throw new Error("wrong db");
  const C = "client-bright-bakery", P = "proj-bakery-redesign", P2 = "proj-bakery-portal", E = "user-employee-alpha";
  const ids = async (who, url, key) => (await call(who, "GET", url)).b[key].map((x) => x.id);
  const assign = (access, who = "admin") => call(who, "PATCH", "/api/clients/" + C, { assignedUserIds: [E], ...(access ? { projectAccess: { [E]: access } } : {}) });
  const row = () => p.clientAssignment.findUnique({ where: { clientId_userId: { clientId: C, userId: E } }, include: { projects: { select: { id: true } } } });
  const foreign = (await p.project.findFirst({ where: { clientId: { not: C } } })).id;

  // module closed for employees
  check("P1", "Employee cannot open client details", (await call("emp", "GET", "/api/clients/" + C)).s === 404);
  let r = (await call("emp", "GET", "/api/clients")).b.clients;
  check("P2", "Employee dropdown list has names only", r.length > 0 && r.every((c) => c.name && !("email" in c) && !("notes" in c) && !("phone" in c) && !("assignments" in c) && !c.chatLink && !("portalTokenHash" in c)), r[0]);
  r = (await call("emp", "GET", "/api/projects")).b.projects;
  check("P3", "Employee project list has no client email or notes", r.length > 0 && r.every((x) => !("email" in x.client) && !("notes" in x.client)));
  check("P4", "Existing assignment still gives all projects", [P, P2].every((x) => r.some((y) => y.id === x)));

  // one project only
  check("P5", "Employee cannot change access", (await assign({ allProjects: true, projectIds: [] }, "emp")).s === 403);
  r = await assign({ allProjects: false, projectIds: [P, foreign, 5] });
  let a = await row();
  check("P6", "Admin gives one project; another client's project is ignored", r.s === 200 && !a.allProjects && a.projects.length === 1 && a.projects[0].id === P, a);
  r = await ids("emp", "/api/projects", "projects");
  check("P7", "Employee sees only that project", r.includes(P) && !r.includes(P2));
  check("P8", "Other project cannot be opened by address", (await call("emp", "GET", "/api/projects/" + P2)).s === 404 && (await call("emp", "GET", `/api/projects/${P2}/sub-projects`)).s === 404 && (await call("emp", "GET", "/api/projects/" + P)).s === 200);
  const manual = (id) => call("emp", "POST", "/api/time", { action: "MANUAL", projectId: id, durationSeconds: 60, startedAt: "2026-10-06T01:00:00Z" });
  check("P9", "Time only on the given project", (await manual(P2)).s === 404 && (await manual(P)).s < 300);
  check("P10", "No client update on the other project", (await call("emp", "POST", `/api/projects/${P2}/updates`, { title: "x", body: "x" })).s === 404);
  for (const [n, list] of [["page", (await call("emp", "GET", "/api/chat/conversations")).b.conversations], ["live", (await socketDo("emp", "get_conversations")).conversations]]) {
    const l = list.map((c) => c.id);
    check("P11-" + n, `Chat list (${n}): client and given project only`, l.includes(C) && l.includes(P) && !l.includes(P2), l);
  }
  check("P12", "Other project's messages are refused", (await call("emp", "GET", "/api/chat/messages?conversationId=" + P2)).s === 403 && (await call("emp", "GET", "/api/chat/messages?conversationId=" + P)).s === 200 && (await call("emp", "POST", "/api/chat/unread", { conversationId: P2 })).s === 403);
  check("P13", "Live chat: join and send refused on the other project, allowed on own", (await socketDo("emp", "join_room", { conversationId: P2 })).success === false && (await socketDo("emp", "send_message", { conversationId: P2, content: "no" })).success === false && (await socketDo("emp", "join_room", { conversationId: P })).success !== false && (await socketDo("emp", "join_room", { conversationId: C })).success !== false);
  r = await call("emp", "GET", "/api/chat/unread");
  check("P14", "Unread counts skip the other project", !(P2 in r.b.unreadCounts) && P in r.b.unreadCounts);

  // meetings
  const when = { startTime: "2027-01-05T10:00:00Z", endTime: "2027-01-05T11:00:00Z", inviteClient: false };
  check("P15", "Employee cannot book a meeting on the other project", (await call("emp", "POST", "/api/events", { title: "QA", projectId: P2, ...when })).s === 403);
  r = await call("admin", "POST", "/api/events", { title: "QA hidden", projectId: P2, ...when });
  check("P16", "Meeting on the other project does not invite or show to the employee", r.s === 200 && !(await ids("emp", "/api/events", "events")).includes(r.b.event.id) && (await p.eventAttendee.count({ where: { eventId: r.b.event.id, userId: E } })) === 0, r);
  r = await call("admin", "POST", "/api/events", { title: "QA shown", projectId: P, ...when });
  check("P17", "Meeting on the given project does", (await ids("emp", "/api/events", "events")).includes(r.b.event.id) && (await p.eventAttendee.count({ where: { eventId: r.b.event.id, userId: E } })) === 1);
  r = (await call("admin", "GET", "/api/projects")).b.projects;
  const team = (id) => r.find((x) => x.id === id).client.assignments.map((x) => x.userId);
  check("P18", "Admin: each project lists its own team", team(P).includes(E) && !team(P2).includes(E));

  // other saves keep the choice
  await assign(null);
  await call("admin", "PATCH", "/api/clients/" + C, { phone: "1" });
  a = await row();
  check("P19", "Saving without a project choice keeps it", !a.allProjects && a.projects.length === 1);
  r = (await call("admin", "GET", "/api/employees")).b;
  const c = r.employees.find((e) => e.id === E).assignedClients.find((x) => x.id === C);
  check("P20", "Employees page shows the choice and the client's projects", c.allProjects === false && c.projectIds[0] === P && r.clients.find((x) => x.id === C).projects.length >= 2, c);

  // new project
  const np = (await call("admin", "POST", "/api/projects", { clientId: C, name: "QA new" })).b.project.id;
  check("P21", "New project hidden when projects were picked", !(await ids("emp", "/api/projects", "projects")).includes(np));
  // from the employee form
  const own = r.employees.find((e) => e.id === E).assignedClients.map((x) => x.id);
  await call("admin", "PATCH", "/api/employees/" + E, { assignedClientIds: own, projectAccess: { [C]: { allProjects: false, projectIds: [np, P2] } } });
  r = await ids("emp", "/api/projects", "projects");
  check("P22", "Employee form changes the projects", r.includes(np) && r.includes(P2) && !r.includes(P));
  // moving a project
  const other = (await p.client.findFirst({ where: { accountId: (await row()).accountId, id: { notIn: [...own, C] }, isActive: true, NOT: { company: "__INTERNAL_GENERAL_TEAM__" } } })) || (await call("admin", "POST", "/api/clients", { name: "QA other", email: "qa-o@clienthub.local" })).b.client;
  await call("admin", "PATCH", "/api/projects/" + np, { clientId: other.id });
  check("P23", "Project moved to another client is no longer visible", !(await ids("emp", "/api/projects", "projects")).includes(np));
  await call("admin", "DELETE", "/api/projects/" + P2).catch(() => null);
  check("P24", "Deleting a picked project works", (await row()).projects.length === 0);
  check("P25", "No project chosen: no projects of that client", !(await ids("emp", "/api/projects", "projects")).includes(P));
  await assign({ allProjects: true, projectIds: [] });
  check("P26", "All projects again", (await ids("emp", "/api/projects", "projects")).includes(P));
  r = await call("admin", "POST", "/api/employees", { name: "QA person", email: "qa-person@clienthub.local", password: "Qa-" + Math.random().toString(36).slice(2) + "9!", role: "EMPLOYEE", assignedClientIds: [C, "nope"], projectAccess: { [C]: { allProjects: false, projectIds: [P] } } });
  a = await p.clientAssignment.findMany({ where: { userId: r.b.employee?.id || r.b.user?.id }, include: { projects: true } });
  check("P27", "New employee can be created with chosen projects", a.length === 1 && !a[0].allProjects && a[0].projects.length === 1, r);
  await done(__dirname + "/../results/access.results.json");
  process.exit(0);
})().catch((e) => { console.error("CRASH", e); process.exit(1); });
