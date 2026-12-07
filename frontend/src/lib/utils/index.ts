// Shared formatting and office-schedule helpers (client and server).
export * from "./formatters";
export * from "./schedule";

/** True when every word of the search text appears somewhere in the given fields (case-insensitive). */
export function matchesSearch(query: string, ...fields: (string | null | undefined)[]): boolean {
  const text = fields.filter(Boolean).join(" ").toLowerCase();
  return query.toLowerCase().split(/\s+/).every((word) => text.includes(word));
}

/** Most recently created first, for lists of records. Dropdowns keep the order the API returns. */
export function newestFirst<T extends { createdAt?: string | Date }>(items: T[]): T[] {
  const time = (item: T) => (item.createdAt ? new Date(item.createdAt).getTime() : 0);
  return [...items].sort((a, b) => time(b) - time(a));
}
