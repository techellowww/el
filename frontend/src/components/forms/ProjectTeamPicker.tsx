/**
 * "Team" section of the New / Edit Project form: which employees work on this project.
 * Employees who see every project of the client are shown ticked and cannot be unticked here
 * (that is changed in Edit Client or on the Employees page).
 */
type TeamEmployee = {
  id: string;
  name: string;
  role: string;
  isActive: boolean;
  assignedClients?: Array<{ id: string; allProjects: boolean; projectIds: string[] }>;
};

const assignmentFor = (emp: TeamEmployee, clientId: string) => emp.assignedClients?.find((c) => c.id === clientId);

/** Employees ticked by name for this project (used to fill the Edit Project form). */
export function projectTeamIds(employees: TeamEmployee[], clientId: string, projectId: string): string[] {
  return employees
    .filter((emp) => {
      const a = assignmentFor(emp, clientId);
      return a && !a.allProjects && a.projectIds.includes(projectId);
    })
    .map((emp) => emp.id);
}

export function ProjectTeamPicker({
  employees,
  clientId,
  value,
  onChange,
}: {
  employees: TeamEmployee[];
  clientId: string;
  value: string[];
  onChange: (ids: string[]) => void;
}) {
  const staff = employees.filter((emp) => emp.role === "EMPLOYEE" && emp.isActive);
  if (!clientId || staff.length === 0) return null;
  const toggle = (id: string) => onChange(value.includes(id) ? value.filter((v) => v !== id) : [...value, id]);

  return (
    <div>
      <label className="block label-text text-text-primary font-medium mb-1.5">Team</label>
      <p className="helper-text text-text-secondary mb-2">
        Tick the employees who work on this project. Only they will see it, track time on it and use its chat.
      </p>
      <div role="group" aria-label="Project team" className="space-y-1 max-h-40 overflow-y-auto p-2 border border-border rounded-xl bg-slate-50">
        {staff.map((emp) => {
          const seesAll = assignmentFor(emp, clientId)?.allProjects === true;
          return (
            <label
              key={emp.id}
              className={`flex items-center gap-2 p-1.5 rounded-lg text-sm ${seesAll ? "cursor-default" : "cursor-pointer hover:bg-white"}`}
            >
              <input
                type="checkbox"
                checked={seesAll || value.includes(emp.id)}
                disabled={seesAll}
                onChange={() => toggle(emp.id)}
                className="rounded border-border text-primary focus:ring-primary disabled:opacity-60"
              />
              <span className="font-medium text-text-primary">{emp.name}</span>
              {seesAll && <span className="text-xs text-text-secondary">(sees all of this client's projects)</span>}
            </label>
          );
        })}
      </div>
    </div>
  );
}
