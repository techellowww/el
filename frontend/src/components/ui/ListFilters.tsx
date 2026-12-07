"use client";

import { Search, X } from "lucide-react";

export interface FilterSelect {
  /** Accessible name, e.g. "Filter by status" */
  label: string;
  /** "ALL" means the filter is off */
  value: string;
  onChange: (value: string) => void;
  /** Text of the "ALL" option, e.g. "All statuses" */
  allLabel: string;
  options: { value: string; label: string }[];
}

/** Search box and dropdown filters shown above a list, with a Clear button while any of them is in use. */
export function ListFilters({
  search,
  onSearch,
  placeholder,
  selects = [],
}: {
  search: string;
  onSearch: (value: string) => void;
  placeholder: string;
  selects?: FilterSelect[];
}) {
  const isFiltered = Boolean(search) || selects.some((s) => s.value !== "ALL");
  const clear = () => {
    onSearch("");
    selects.forEach((s) => s.onChange("ALL"));
  };

  return (
    <div className="rounded-card bg-white border border-border p-3 sm:p-4 shadow-sm flex flex-col md:flex-row md:items-center gap-3">
      <div className="relative flex-1 md:max-w-md">
        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          aria-label={placeholder}
          placeholder={placeholder}
          value={search}
          onChange={(e) => onSearch(e.target.value)}
          className="w-full pl-9 pr-4 py-2 bg-slate-50 border border-border rounded-xl text-xs text-text-primary placeholder:text-slate-400 focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary"
        />
      </div>
      <div className="flex flex-wrap items-center gap-2 md:ml-auto">
        {selects.map((s) => (
          <select
            key={s.label}
            aria-label={s.label}
            value={s.value}
            onChange={(e) => s.onChange(e.target.value)}
            className="flex-1 md:flex-none min-w-[130px] max-w-full md:max-w-[200px] px-3 py-2 rounded-xl border border-border bg-white text-xs font-medium text-text-primary cursor-pointer focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary"
          >
            <option value="ALL">{s.allLabel}</option>
            {s.options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        ))}
        {isFiltered && (
          <button
            type="button"
            onClick={clear}
            className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-medium text-text-secondary hover:text-text-primary transition cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            <span>Clear</span>
          </button>
        )}
      </div>
    </div>
  );
}
