/**
 * <option>s for a "which project?" <select>, shared by every timer / time-entry form.
 * A project with sub-projects becomes an <optgroup>: the main project plus one option per sub-project,
 * whose value is "projectId::subId::subName". Read the choice back with splitProjectChoice().
 */
export function ProjectOptions({ projects }: { projects: any[] }) {
  return (
    <>
      {projects.map((p) => {
        const clientLabel = p.client?.name ? ` · ${p.client.name}` : "";
        if (!Array.isArray(p.subProjects) || p.subProjects.length === 0) {
          return (
            <option key={p.id} value={p.id}>
              {p.name}
              {clientLabel}
            </option>
          );
        }
        return (
          <optgroup key={p.id} label={`${p.name}${clientLabel}`}>
            <option value={p.id}>{p.name} (General / Main)</option>
            {p.subProjects.map((sub: any) => (
              <option key={sub.id} value={`${p.id}::${sub.id}::${sub.name}`}>
                ↳ {sub.name}
              </option>
            ))}
          </optgroup>
        );
      })}
    </>
  );
}

/**
 * Turns a ProjectOptions value into the project id to save and the description to store.
 * A sub-project choice prefixes the description with "[Sub-project name]".
 */
export function splitProjectChoice(value: string, description = ""): { projectId: string; description: string } {
  const desc = (description || "").trim();
  if (!value.includes("::")) return { projectId: value, description: desc };
  const [projectId, subId, subName] = value.split("::");
  const label = subName || subId;
  return { projectId, description: desc ? `[${label}] ${desc}` : `[${label}]` };
}
