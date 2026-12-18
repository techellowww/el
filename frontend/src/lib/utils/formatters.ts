/**
 * Common formatting and display utility functions across the application.
 */

export interface StageBadge {
  bg: string;
  label: string;
  step: number;
}

/**
 * Returns consistent badge color styling, display label, and progress step (1-4) for a delivery stage.
 * Used across Dashboard, Projects, Tasks, and Client Portal.
 */
export function getStageBadge(stage: string): StageBadge {
  switch (stage) {
    case "DISCOVERY":
      return { bg: "bg-blue-50 text-blue-700 border-blue-200", label: "Discovery", step: 1 };
    case "IN_PROGRESS":
      return { bg: "bg-amber-50 text-amber-700 border-amber-200", label: "In Progress", step: 2 };
    case "AWAITING_REVIEW":
      return { bg: "bg-purple-50 text-purple-700 border-purple-200", label: "Review", step: 3 };
    case "LIVE":
      return { bg: "bg-emerald-50 text-emerald-700 border-emerald-200", label: "Live", step: 4 };
    default:
      return { bg: "bg-slate-50 text-slate-700 border-slate-200", label: stage, step: 1 };
  }
}

/**
 * Formats elapsed seconds into standard HH:MM:SS clock format.
 */
export function formatSecondsToTimer(totalSeconds: number): string {
  const safeSec = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safeSec / 3600);
  const minutes = Math.floor((safeSec % 3600) / 60);
  const seconds = safeSec % 60;
  return `${hours.toString().padStart(2, "0")}:${minutes.toString().padStart(2, "0")}:${seconds.toString().padStart(2, "0")}`;
}

/** Short tracked time, e.g. "2h 05m", "14m" or "38s". */
export function formatDuration(totalSeconds: number): string {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  if (seconds < 60) return `${seconds}s`;
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return hours > 0 ? `${hours}h ${String(minutes).padStart(2, "0")}m` : `${minutes}m`;
}

/** Entries saved before tasks had their own field carry the task name in the text as "[Task name]". */
export function entryNotes(entry: { description?: string | null; subProject?: { name: string } | null }): string {
  const text = entry.description || "";
  return entry.subProject ? text.replace(`[${entry.subProject.name}]`, "").replace(/ {2,}/g, " ").trim() : text;
}

/**
 * Notes of a time entry as a client may see them (invoice lines): without the app's own tags such as
 * "[Overtime]" or "[Auto-stopped: 15 minutes of inactivity ...]", which describe staff monitoring.
 */
export function clientFacingNotes(entry: { description?: string | null; subProject?: { name: string } | null }): string {
  return entryNotes(entry)
    .replace(/\[(Auto-stopped|Overtime)[^\]]*\]/gi, "")
    .replace(/^[\s\-–—:]+|[\s\-–—:]+$/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/** Today in the person's own timezone ("YYYY-MM-DD"), for the min / max of date fields. */
export function todayLocalDate(): string {
  return formatLocalDate(new Date());
}

/**
 * Keeps a typed date ("YYYY-MM-DD") between min and max; the picker already greys out the rest.
 * A year that is still being typed (0002, 0020, 0202) is left alone.
 */
export function clampDate(value: string, min?: string, max?: string): string {
  if (!value || value < "1000") return value;
  if (max && value > max) return max;
  if (min && value < min) return min;
  return value;
}

/**
 * Formats a Date object or ISO string into a local YYYY-MM-DD string for HTML date inputs.
 */
export function formatLocalDate(date: Date | string): string {
  const d = typeof date === "string" ? new Date(date) : date;
  if (isNaN(d.getTime())) return "";
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Safely extracts up to 2 uppercase initials from a name (e.g. "Sarah Jenkins (Admin)" -> "SJ").
 */
export function getInitials(name?: string | null): string {
  if (!name) return "U";
  const clean = name.replace(/\(.*?\)/g, "").trim();
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase() || "U";
}
