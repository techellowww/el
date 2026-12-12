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

/** Time Sheet summary: each project in the filtered entries, with the time spent on every sub task under it. */
export function TimeByTask({ entries }: { entries: any[] }) {
  const projects = new Map<string, TimeGroup>();
  const tasks = new Map<string, Map<string, TimeGroup>>();
  for (const entry of entries) {
    const seconds = entry.durationSeconds || 0;
    addTo(projects, entry.projectId, entry.project?.name || "—", seconds);
    if (!tasks.has(entry.projectId)) tasks.set(entry.projectId, new Map());
    addTo(tasks.get(entry.projectId)!, entry.subProjectId || "general", entry.subProject?.name || "General (no sub task)", seconds);
  }
  if (projects.size === 0) return null;

  return (
    <div className="space-y-4" data-testid="time-by-task">
      <h2 className="section-heading text-text-primary flex items-center gap-2">
        <ListChecks className="w-5 h-5 text-primary" />
        <span>Time by Project &amp; Sub Task</span>
      </h2>
      <div className="list-scroll">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
          {byTime(projects).map(([projectId, project]) => (
            <div key={projectId} className="bg-white border border-border rounded-card shadow-xs overflow-hidden">
              <div className="px-4 py-3 bg-slate-50 border-b border-border flex items-center justify-between gap-3">
                <span className="font-semibold text-sm text-text-primary flex items-center gap-2 min-w-0">
                  <Briefcase className="w-4 h-4 text-primary shrink-0" />
                  <span className="break-words min-w-0">{project.name}</span>
                </span>
                <span className="font-mono font-bold text-sm text-text-primary whitespace-nowrap">{formatDuration(project.seconds)}</span>
              </div>
              <ul className="divide-y divide-border">
                {byTime(tasks.get(projectId)!).map(([taskId, task]) => (
                  <li key={taskId} className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs sm:text-sm">
                    <span className="min-w-0 break-words text-text-primary">
                      {task.name}
                      <span className="text-xs text-text-secondary ml-2 whitespace-nowrap">
                        {task.sessions} {task.sessions === 1 ? "session" : "sessions"}
                      </span>
                    </span>
                    <span className="font-mono font-semibold text-text-primary whitespace-nowrap">{formatDuration(task.seconds)}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
