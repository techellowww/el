/**
 * Global application constants
 */

/** Keyboard and mouse inactivity limits for a running timer. */
export const INACTIVITY_THRESHOLDS = {
  warnMs: 10 * 60 * 1000, // 10 minutes: warning
  autoCutMs: 15 * 60 * 1000, // 15 minutes: timer stops automatically
} as const;

/** Company value of the hidden per-account client record that holds the General team chat. */
export const GENERAL_TEAM_COMPANY = "__INTERNAL_GENERAL_TEAM__";

/** Prisma client filter that leaves out the General team record (NULL companies are kept). */
export const EXCLUDE_GENERAL_TEAM = {
  OR: [{ company: null }, { company: { not: GENERAL_TEAM_COMPANY } }],
};
