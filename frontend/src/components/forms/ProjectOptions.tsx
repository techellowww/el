/**
 * <option>s for a "which project?" <select>, shared by every timer / time-entry form.
 * A project with sub tasks becomes an <optgroup>: the project in general plus one option per sub task,
 * whose value is "projectId::subTaskId". Read the choice back with splitProjectChoice().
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
            <option value={p.id}>{p.name} (General)</option>
            {p.subProjects.map((task: any) => (
              // The project name is repeated because a closed <select> shows only the chosen option
              <option key={task.id} value={`${p.id}::${task.id}`}>
                ↳ {task.name} ({p.name})
              </option>
            ))}
          </optgroup>
        );
      })}
    </>
  );
}

/** Turns a ProjectOptions value into the project and (optional) sub task to save. */
export function splitProjectChoice(value: string): { projectId: string; subProjectId?: string } {
  const [projectId, subProjectId] = value.split("::");
  return { projectId, subProjectId };
}
