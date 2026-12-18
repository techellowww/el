import { Fragment } from "react";
import { Briefcase, ListChecks } from "lucide-react";
import { formatDuration } from "@/lib/utils";

interface TimeGroup {
  name: string;
  seconds: number;
  sessions: number;
}

function addTo(groups: Map<string, TimeGroup>, key: string, name: string, seconds: number) {
  const group = groups.get(key) || { name, seconds: 0, sessions: 0 };
  group.seconds += seconds;
  group.sessions += 1;
  groups.set(key, group);
}

const byTime = (groups: Map<string, TimeGroup>) => [...groups.entries()].sort((a, b) => b[1].seconds - a[1].seconds);

const sessionCount = (n: number) => `${n} ${n === 1 ? "session" : "sessions"}`;

/** Part of the total as a bar and a percentage. */
function Share({ seconds, total, light = false }: { seconds: number; total: number; light?: boolean }) {
  const percent = total > 0 ? (seconds / total) * 100 : 0;
  return (
    <div className="flex items-center gap-3">
      <div className="h-1.5 flex-1 rounded-full bg-slate-100 overflow-hidden">
        <div className={`h-full rounded-full ${light ? "bg-primary/40" : "bg-primary"}`} style={{ width: `${percent}%` }} />
      </div>
      <span className="w-10 text-right text-xs text-text-secondary tabular-nums">
        {percent > 0 && percent < 1 ? "<1" : Math.round(percent)}%
      </span>
    </div>
  );
}

/**
 * Time Sheet summary: one row per project in the filtered entries, with its tasks under it.
 * A project without tasks is a single row. On a phone the client and sessions move under the name.
 */
export function TimeByTask({ entries }: { entries: any[] }) {
  const projects = new Map<string, TimeGroup>();
  const clients = new Map<string, string>();
  const tasks = new Map<string, Map<string, TimeGroup>>();
  let total = 0;
  for (const entry of entries) {
    const seconds = entry.durationSeconds || 0;
    total += seconds;
    addTo(projects, entry.projectId, entry.project?.name || "—", seconds);
    if (entry.client?.name) clients.set(entry.projectId, entry.client.name);
    if (!tasks.has(entry.projectId)) tasks.set(entry.projectId, new Map());
    addTo(tasks.get(entry.projectId)!, entry.subProjectId || "general", entry.subProject?.name || "General (no task)", seconds);
  }
  if (projects.size === 0) return null;

  return (
    <div className="space-y-4" data-testid="time-by-task">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <h2 className="section-heading text-text-primary flex items-center gap-2">
          <ListChecks className="w-5 h-5 text-primary" />
          <span>Time by Project &amp; Task</span>
          <span className="text-xs font-normal text-text-secondary">
            ({projects.size} {projects.size === 1 ? "project" : "projects"})
          </span>
        </h2>
        <span className="text-xs text-text-secondary">Sorted by most time first</span>
      </div>

      <div className="bg-white border border-border rounded-card overflow-hidden shadow-sm">
        <div className="list-scroll">
          <table className="w-full text-left">
            <thead className="sticky top-0 z-10 bg-slate-50">
              <tr className="border-b border-border text-text-secondary table-header-text uppercase font-semibold text-xs">
                <th className="py-3 px-4">Project &amp; Task</th>
                <th className="py-3 px-4 hidden md:table-cell">Client</th>
                <th className="py-3 px-4 hidden md:table-cell">Sessions</th>
                <th className="py-3 px-4 hidden sm:table-cell w-[30%]">Share of Time</th>
                <th className="py-3 px-4 text-right">Time</th>
              </tr>
            </thead>
            <tbody className="text-text-primary text-xs sm:text-sm">
              {byTime(projects).map(([projectId, project]) => {
                const projectTasks = byTime(tasks.get(projectId)!);
                const hasTasks = projectTasks.some(([taskId]) => taskId !== "general");
                const client = clients.get(projectId);
                return (
                  <Fragment key={projectId}>
                    <tr className="border-t border-border first:border-t-0" data-testid="time-by-task-project">
                      <td className="py-3 px-4">
                        <div className="flex items-start gap-2 font-semibold">
                          <Briefcase className="w-4 h-4 mt-0.5 text-primary shrink-0" />
                          <div className="min-w-0 break-words">
                            {project.name}
                            <span className="block md:hidden text-xs font-normal text-text-secondary">
                              {[client, sessionCount(project.sessions)].filter(Boolean).join(" · ")}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 hidden md:table-cell">{client || "—"}</td>
                      <td className="py-3 px-4 hidden md:table-cell text-text-secondary tabular-nums">{project.sessions}</td>
                      <td className="py-3 px-4 hidden sm:table-cell">
                        <Share seconds={project.seconds} total={total} />
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold whitespace-nowrap">{formatDuration(project.seconds)}</td>
                    </tr>
                    {hasTasks &&
                      projectTasks.map(([taskId, task]) => (
                        <tr key={taskId} className="bg-slate-50/60" data-testid="time-by-task-task">
                          <td className="py-2 pl-10 pr-4">
                            <div className="min-w-0 break-words text-text-secondary">
                              {task.name}
                              <span className="block md:hidden text-xs">{sessionCount(task.sessions)}</span>
                            </div>
                          </td>
                          <td className="hidden md:table-cell" />
                          <td className="py-2 px-4 hidden md:table-cell text-text-secondary tabular-nums">{task.sessions}</td>
                          <td className="py-2 px-4 hidden sm:table-cell">
                            <Share seconds={task.seconds} total={total} light />
                          </td>
                          <td className="py-2 px-4 text-right font-mono text-text-secondary whitespace-nowrap">{formatDuration(task.seconds)}</td>
                        </tr>
                      ))}
                  </Fragment>
                );
              })}
            </tbody>
            <tfoot className="sticky bottom-0 bg-slate-50">
              <tr className="border-t border-border text-xs sm:text-sm font-semibold text-text-primary">
                <td className="py-3 px-4">Total</td>
                <td className="hidden md:table-cell" />
                <td className="py-3 px-4 hidden md:table-cell tabular-nums">{entries.length}</td>
                <td className="hidden sm:table-cell" />
                <td className="py-3 px-4 text-right font-mono font-bold whitespace-nowrap">{formatDuration(total)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  );
}
