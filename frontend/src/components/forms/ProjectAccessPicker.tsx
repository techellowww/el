/** What an assigned employee may see of a client: every project (new ones too), or only the picked ones. */
export type ProjectAccess = { allProjects: boolean; projectIds: string[] };

export const ALL_PROJECTS: ProjectAccess = { allProjects: true, projectIds: [] };

/** Short text for cards, e.g. "all projects" or "2 projects" (active ones only). */
export function projectAccessLabel(access: ProjectAccess, projects: Array<{ id: string }>): string {
  if (access.allProjects) return "all projects";
  const count = projects.filter((p) => access.projectIds.includes(p.id)).length;
  return count === 0 ? "no projects" : `${count} project${count === 1 ? "" : "s"}`;
}

/** Shown under a ticked employee (client form) or a ticked client (employee form). */
export function ProjectAccessPicker({
  label,
  projects,
  value,
  onChange,
}: {
  label: string;
  projects: Array<{ id: string; name: string }>;
  value: ProjectAccess;
  onChange: (value: ProjectAccess) => void;
}) {
  const toggle = (id: string) =>
    onChange({
      ...value,
      projectIds: value.projectIds.includes(id) ? value.projectIds.filter((p) => p !== id) : [...value.projectIds, id],
    });
  const pickedCount = projects.filter((p) => value.projectIds.includes(p.id)).length;
  const rowClass = "flex items-start gap-2 py-1 cursor-pointer text-xs text-text-primary";

  return (
    <div role="group" aria-label={label} className="ml-7 mb-1.5 pl-3 border-l-2 border-blue-200">
      <label className={rowClass}>
        <input
          type="checkbox"
          checked={value.allProjects}
          onChange={(e) => onChange({ ...value, allProjects: e.target.checked })}
          className="mt-0.5 rounded border-border text-primary focus:ring-primary"
        />
        <span>All projects, including new ones</span>
      </label>
      {!value.allProjects && (
        <>
          {projects.map((p) => (
            <label key={p.id} className={rowClass}>
              <input
                type="checkbox"
                checked={value.projectIds.includes(p.id)}
                onChange={() => toggle(p.id)}
                className="mt-0.5 rounded border-border text-primary focus:ring-primary"
              />
              <span className="break-words min-w-0">{p.name}</span>
            </label>
          ))}
          {pickedCount === 0 && (
            <p className="text-xs text-amber-700 py-1">
              {projects.length === 0 ? "This client has no projects yet." : "No project chosen."} Only the client chat will be visible.
            </p>
          )}
        </>
      )}
    </div>
  );
}
