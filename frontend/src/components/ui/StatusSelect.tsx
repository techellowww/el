/** Active / Inactive dropdown on a client or project card. */
export function StatusSelect({ name, isActive, onChange }: { name: string; isActive: boolean; onChange: (isActive: boolean) => void }) {
  return (
    <select
      aria-label={`Status of ${name}`}
      title="Inactive records are shown on this page only"
      value={isActive ? "ACTIVE" : "INACTIVE"}
      onChange={(e) => onChange(e.target.value === "ACTIVE")}
      className={`label-text font-medium px-2.5 py-1 rounded-full border cursor-pointer focus:outline-none ${
        isActive ? "bg-green-50 text-success border-green-200" : "bg-slate-200 text-slate-700 border-slate-300"
      }`}
    >
      <option value="ACTIVE">Active</option>
      <option value="INACTIVE">Inactive</option>
    </select>
  );
}

/** Options for the "status" dropdown in ListFilters. */
export const STATUS_FILTER_OPTIONS = [
  { value: "ACTIVE", label: "Active" },
  { value: "INACTIVE", label: "Inactive" },
];

export function matchesStatus(filter: string, isActive: boolean): boolean {
  return filter === "ALL" || (filter === "ACTIVE") === isActive;
}
