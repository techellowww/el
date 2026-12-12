const { call, p, check, done, sleep } = require("./lib.js");
(async () => {
  const db = (await p.$queryRawUnsafe("select current_database() d"))[0].d;
  if (db !== "el_app_qa") throw new Error("wrong db " + db);
  const P = "proj-bakery-redesign", OTHER = "proj-apex-fleet";
  const mk = (who, pid, name) => call(who, "POST", `/api/projects/${pid}/sub-projects`, { name });
  let r = await mk("emp", P, "x");
  check("ST1", "Employee cannot create a sub task", r.s === 403, r);
  const a = (await mk("admin", P, "QA design")).b.subProject, b = (await mk("admin", OTHER, "QA other")).b.subProject;
  const proj = async (who, id = P) => (await call(who, "GET", "/api/projects")).b.projects.find((x) => x.id === id);
  const before = { admin: await proj("admin"), emp: await proj("emp") };

  r = await call("emp", "POST", "/api/time", { action: "START", projectId: P, subProjectId: b.id, screenShared: true, deviceId: "d" });
  check("ST2", "Sub task of another project is refused", r.s === 404, r);
  r = await call("emp", "POST", "/api/time", { action: "START", projectId: P, subProjectId: a.id, description: "work", screenShared: true, deviceId: "d" });
  check("ST3", "Employee timer starts on a sub task", r.s === 200 && r.b.timer.subProject?.name === "QA design", r);
  r = await call("emp", "GET", "/api/time");
  check("ST4", "Running timer reports its sub task", r.b.activeTimer?.subProject?.name === "QA design", r.b.activeTimer);
  await sleep(2200);
  r = await call("emp", "POST", "/api/time", { action: "STOP", deviceId: "d" });
  check("ST5", "Stopped entry keeps its sub task", r.b.entry?.subProjectId === a.id, r);
  const t1 = r.b.entry.durationSeconds;
  r = await call("admin", "POST", "/api/time", { action: "MANUAL", projectId: P, subProjectId: a.id, durationSeconds: 1800, startedAt: "2026-10-05T01:00:00Z" });
  check("ST6", "Manual time on a sub task", r.s === 200 && r.b.entry.subProject?.name === "QA design", r);
  r = await call("admin", "POST", "/api/time", { action: "MANUAL", projectId: P, durationSeconds: 600, startedAt: "2026-10-05T03:00:00Z" });
  check("ST7", "Time without a sub task still works", r.s === 200 && r.b.entry.subProjectId === null, r);

  const after = { admin: await proj("admin"), emp: await proj("emp") };
  const sec = (x) => x.subProjects.find((s) => s.id === a.id).trackedSeconds;
  check("ST8", "Admin sees the whole team's time on the sub task", sec(after.admin) === t1 + 1800, sec(after.admin));
  check("ST9", "Employee sees only their own time", sec(after.emp) === t1 && after.emp.trackedSeconds === before.emp.trackedSeconds + t1, sec(after.emp));
  check("ST10", "General time is separate and totals add up", after.admin.generalSeconds === before.admin.generalSeconds + 600 && after.admin.trackedSeconds === before.admin.trackedSeconds + t1 + 2400, after.admin.trackedSeconds);

  await call("admin", "PATCH", `/api/projects/${P}/sub-projects/${a.id}`, { name: "QA renamed" });
  r = await call("admin", "GET", "/api/time?startDate=2026-10-05&endDate=2026-10-05");
  check("ST11", "Renaming a sub task updates its past entries", r.b.entries.some((e) => e.subProject?.name === "QA renamed"), r.b.entries);
  r = await call("admin", "DELETE", `/api/projects/${P}/sub-projects/${a.id}`);
  const rows = (await call("admin", "GET", "/api/time?startDate=2026-10-05&endDate=2026-10-05")).b.entries;
  const end = await proj("admin");
  check("ST12", "Deleting a sub task keeps its time and name", r.s === 200 && rows.some((e) => !e.subProjectId && e.description === "[QA renamed]") && end.trackedSeconds === after.admin.trackedSeconds, rows);
  await call("admin", "DELETE", `/api/projects/${OTHER}/sub-projects/${b.id}`);
  await done(__dirname + "/../results/subtask.results.json");
})();
