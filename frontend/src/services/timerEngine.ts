import { prisma } from '@/lib/db';
import { logAuditEvent } from './audit';
import { toZonedTime, formatInTimeZone, fromZonedTime } from 'date-fns-tz';
import { findAccountSetting, listAccountIds } from './accountSettings';

export interface DayTiming {
  start: string;
  end: string;
}

export interface DayTimingsMap {
  MON: DayTiming;
  TUE: DayTiming;
  WED: DayTiming;
  THU: DayTiming;
  FRI: DayTiming;
  SAT: DayTiming;
  SUN: DayTiming;
  [day: string]: DayTiming;
}

export interface OfficeScheduleConfig {
  openingTime: string; // "09:00"
  closingTime: string; // "18:00"
  workingDays: string; // "MON,TUE,WED,THU,FRI"
  timezone: string;    // "Asia/Kolkata"
  allowOutsideHours: boolean;
  autoCutoffEnabled: boolean;
  dayTimings?: string | DayTimingsMap | null;
}

export const DEFAULT_DAY_TIMINGS: DayTimingsMap = {
  MON: { start: '09:00', end: '18:00' },
  TUE: { start: '09:00', end: '18:00' },
  WED: { start: '09:00', end: '18:00' },
  THU: { start: '09:00', end: '18:00' },
  FRI: { start: '09:00', end: '18:00' },
  SAT: { start: '09:00', end: '18:00' },
  SUN: { start: '09:00', end: '18:00' },
};

const DEFAULT_SCHEDULE: OfficeScheduleConfig = {
  openingTime: '09:00',
  closingTime: '18:00',
  workingDays: 'MON,TUE,WED,THU,FRI,SAT,SUN',
  timezone: 'Asia/Kolkata',
  allowOutsideHours: true,
  autoCutoffEnabled: true,
  dayTimings: JSON.stringify(DEFAULT_DAY_TIMINGS),
};

export function parseDayTimings(raw?: string | DayTimingsMap | null): DayTimingsMap {
  if (!raw) return DEFAULT_DAY_TIMINGS;
  if (typeof raw === 'object') return { ...DEFAULT_DAY_TIMINGS, ...raw };
  try {
    const parsed = JSON.parse(raw);
    return { ...DEFAULT_DAY_TIMINGS, ...parsed };
  } catch {
    return DEFAULT_DAY_TIMINGS;
  }
}

export function getOpeningTimeForDate(date: Date, schedule: OfficeScheduleConfig): string {
  const dayTimings = parseDayTimings(schedule.dayTimings);
  const dayOfWeek = formatInTimeZone(date, schedule.timezone, 'EEE').toUpperCase();
  if (dayTimings[dayOfWeek]?.start) {
    return dayTimings[dayOfWeek].start;
  }
  return schedule.openingTime || '09:00';
}

export function getClosingTimeForDate(date: Date, schedule: OfficeScheduleConfig): string {
  const dayTimings = parseDayTimings(schedule.dayTimings);
  const dayOfWeek = formatInTimeZone(date, schedule.timezone, 'EEE').toUpperCase();
  if (dayTimings[dayOfWeek]?.end) {
    return dayTimings[dayOfWeek].end;
  }
  return schedule.closingTime || '18:00';
}

// Office schedules are per account (see services/accountSettings.ts). Cached briefly per account.
const scheduleCache = new Map<string, { schedule: OfficeScheduleConfig; at: number }>();

export function invalidateOfficeScheduleCache(accountId?: string): void {
  if (accountId) scheduleCache.delete(accountId);
  else scheduleCache.clear();
}

export async function getOfficeSchedule(accountId?: string | null): Promise<OfficeScheduleConfig> {
  const key = accountId || '__none__';
  const now = Date.now();
  const cached = scheduleCache.get(key);
  if (cached && now - cached.at < 30000) {
    return cached.schedule;
  }

  const schedule = accountId ? await findAccountSetting('schedule', accountId) : null;

  const resolved: OfficeScheduleConfig = schedule
    ? {
        openingTime: schedule.openingTime,
        closingTime: schedule.closingTime,
        workingDays: schedule.workingDays,
        timezone: schedule.timezone,
        allowOutsideHours: schedule.allowOutsideHours,
        autoCutoffEnabled: schedule.autoCutoffEnabled,
        dayTimings: schedule.dayTimings || JSON.stringify(DEFAULT_DAY_TIMINGS),
      }
    : DEFAULT_SCHEDULE;

  scheduleCache.set(key, { schedule: resolved, at: now });
  return resolved;
}

// ---------------------------------------------------------------------------
// Server-authoritative timer lifecycle helpers (pause / heartbeat / finalize)
// ---------------------------------------------------------------------------

/** Client heartbeat cadence (ms). The browser sends HEARTBEAT this often while a timer exists. */
export const TIMER_HEARTBEAT_INTERVAL_MS = 30 * 1000;

/**
 * A timer whose client has not sent a heartbeat for this long is considered abandoned
 * (tab closed, browser killed, device asleep or offline) and is finalized.
 * 3 minutes tolerates several missed beats, background-tab throttling (Chrome limits hidden tabs to
 * roughly one timer per minute) and short network interruptions, while still stopping an abandoned timer quickly.
 */
export const TIMER_STALE_AFTER_MS = 3 * 60 * 1000;

type TimerLike = {
  startedAt: Date | string;
  pausedAt?: Date | string | null;
  pausedSeconds?: number | null;
};

/**
 * Seconds of tracked (non-paused) time between startedAt and `end`.
 * If the entry is currently paused, time after pausedAt never counts.
 */
export function computeActiveSeconds(entry: TimerLike, end: Date): number {
  const startMs = new Date(entry.startedAt).getTime();
  let endMs = end.getTime();
  if (entry.pausedAt) {
    endMs = Math.min(endMs, new Date(entry.pausedAt).getTime());
  }
  const raw = Math.round((endMs - startMs) / 1000) - (entry.pausedSeconds || 0);
  return Math.max(0, raw);
}

/** Start of the calendar day (in the given timezone) containing `date`, returned as a UTC instant. */
export function startOfDayInTimeZone(date: Date, tz: string): Date {
  const ymd = formatInTimeZone(date, tz, 'yyyy-MM-dd');
  return fromZonedTime(`${ymd}T00:00:00`, tz);
}

/** Total tracked seconds already logged by a user on the (timezone-local) day of `date`. */
export async function getUserTrackedSecondsForDay(params: {
  accountId: string;
  userId: string;
  date: Date;
  timezone: string;
  excludeEntryId?: string;
}): Promise<number> {
  const dayStart = startOfDayInTimeZone(params.date, params.timezone);
  const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000 - 1);
  const entries = await prisma.timeEntry.findMany({
    where: {
      accountId: params.accountId,
      userId: params.userId,
      isRunning: false,
      startedAt: { gte: dayStart, lte: dayEnd },
      ...(params.excludeEntryId ? { id: { not: params.excludeEntryId } } : {}),
    },
    select: { durationSeconds: true },
  });
  return entries.reduce((acc: number, e: { durationSeconds: number | null }) => acc + (e.durationSeconds || 0), 0);
}

/**
 * Finalize running timers whose client heartbeat has gone stale.
 * The end time is the last moment the client was known to be tracking (pause time or last heartbeat),
 * so abandoned sessions are not credited with the time after the tab disappeared.
 */
export async function finalizeStaleTimers(filter?: { userId?: string; accountId?: string }): Promise<{ finalized: number }> {
  const now = new Date();
  const staleBefore = new Date(now.getTime() - TIMER_STALE_AFTER_MS);

  const candidates = await prisma.timeEntry.findMany({
    where: {
      isRunning: true,
      ...(filter?.userId ? { userId: filter.userId } : {}),
      ...(filter?.accountId ? { accountId: filter.accountId } : {}),
      OR: [
        { lastActivityAt: { lt: staleBefore } },
        { lastActivityAt: null, startedAt: { lt: staleBefore } },
      ],
    },
  });

  let finalized = 0;
  for (const entry of candidates as any[]) {
    const lastSeen: Date = entry.lastActivityAt ? new Date(entry.lastActivityAt) : new Date(entry.startedAt);
    const endAt = entry.pausedAt ? new Date(entry.pausedAt) : lastSeen;
    const durationSeconds = computeActiveSeconds(entry, endAt);
    const note = entry.pausedAt
      ? '[Auto-stopped: session was paused and the app was closed]'
      : '[Auto-stopped: connection lost - no heartbeat from the app]';

    // Conditional update so two workers can never finalize the same entry twice
    const result = await prisma.timeEntry.updateMany({
      where: { id: entry.id, isRunning: true },
      data: {
        isRunning: false,
        stoppedAt: endAt,
        durationSeconds,
        pausedAt: null,
        description: entry.description ? `${entry.description} ${note}` : note,
      },
    });

    if (result.count > 0) {
      finalized++;
      await logAuditEvent({
        userId: entry.userId,
        accountId: entry.accountId,
        action: 'TIMER_HEARTBEAT_TIMEOUT',
        targetEntity: 'TimeEntry',
        targetId: entry.id,
        mandatoryReason: 'Timer finalized because the client stopped sending heartbeats.',
        details: {
          lastHeartbeatAt: lastSeen.toISOString(),
          stoppedAt: endAt.toISOString(),
          durationSeconds,
          wasPaused: Boolean(entry.pausedAt),
        },
      });
    }
  }
  return { finalized };
}

/**
 * Evaluates whether a given timestamp falls within regular office hours.
 */
export function evaluateTimeClassification(
  date: Date,
  schedule: OfficeScheduleConfig
): {
  isOutsideHours: boolean;
  classification: 'REGULAR' | 'OUTSIDE_HOURS' | 'AMBIGUOUS_REVIEW';
  needsReview: boolean;
  reason?: string;
} {
  try {
    const dayOfWeek = formatInTimeZone(date, schedule.timezone, 'EEE').toUpperCase(); // MON, TUE, etc.
    const timeOfDay = formatInTimeZone(date, schedule.timezone, 'HH:mm'); // 14:30

    // Resolve day-wise opening and closing times
    const openingTime = getOpeningTimeForDate(date, schedule);
    const closingTime = getClosingTimeForDate(date, schedule);

    const [openH, openM] = openingTime.split(':').map(Number);
    const [closeH, closeM] = closingTime.split(':').map(Number);
    const [curH, curM] = timeOfDay.split(':').map(Number);

    const openMinutes = openH * 60 + openM;
    const closeMinutes = closeH * 60 + closeM;
    const currentMinutes = curH * 60 + curM;

    const workingDays = (schedule.workingDays || 'MON,TUE,WED,THU,FRI')
      .split(',')
      .map((d) => d.trim().toUpperCase());

    if (!workingDays.includes(dayOfWeek)) {
      return {
        isOutsideHours: true,
        classification: 'OUTSIDE_HOURS',
        needsReview: true,
        reason: `Tracked on ${dayOfWeek}, which is outside scheduled working days (${schedule.workingDays}).`,
      };
    }

    // Normal daytime schedule (e.g., 09:00 to 18:00)
    if (closeMinutes > openMinutes) {
      if (currentMinutes < openMinutes || currentMinutes >= closeMinutes) {
        return {
          isOutsideHours: true,
          classification: 'OUTSIDE_HOURS',
          needsReview: true,
          reason: `Tracked at ${timeOfDay} on ${dayOfWeek}, outside standard hours ${openingTime}-${closingTime}.`,
        };
      }
    } else if (closeMinutes < openMinutes) {
      // Overnight schedule (e.g., 20:00 to 05:00)
      const isInOvernight = currentMinutes >= openMinutes || currentMinutes < closeMinutes;
      if (!isInOvernight) {
        return {
          isOutsideHours: true,
          classification: 'OUTSIDE_HOURS',
          needsReview: true,
          reason: `Tracked at ${timeOfDay} on ${dayOfWeek}, outside overnight hours ${openingTime}-${closingTime}.`,
        };
      }
    }

    return {
      isOutsideHours: false,
      classification: 'REGULAR',
      needsReview: false,
    };
  } catch (err) {
    console.error('Error evaluating office hours classification:', err);
    return {
      isOutsideHours: false,
      classification: 'AMBIGUOUS_REVIEW',
      needsReview: true,
      reason: 'Failed to calculate timezone schedule. Flagged for review.',
    };
  }
}

/**
 * Rule 1 & Rule 4: Start a project timer with single-active-timer atomicity.
 * If another timer is running, atomically stop it and start the new one.
 */
export async function startProjectTimer({
  userId,
  projectId,
  notes,
  targetDurationMinutes,
  isOvertime,
}: {
  userId: string;
  projectId: string;
  notes?: string;
  targetDurationMinutes?: number;
  isOvertime?: boolean;
}) {
  const schedule = await getOfficeSchedule();
  const now = new Date();

  // 1. Verify permitted project assignment or Admin access
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, role: true, isActive: true },
  });

  if (!user || !user.isActive) {
    throw new Error('User account is inactive or not found.');
  }

  const project = await prisma.project.findUnique({
    where: { id: projectId },
  });

  if (!project) {
    throw new Error('Project not found.');
  }

  // 2. Classify start time against office hours
  const classificationResult = evaluateTimeClassification(now, schedule);
  const isOvertimeSession = Boolean(
    isOvertime ||
    classificationResult.isOutsideHours ||
    (notes && /\[Overtime\]/i.test(notes))
  );

  if (classificationResult.isOutsideHours && !schedule.allowOutsideHours && !isOvertimeSession && user.role !== 'ADMIN') {
    throw new Error('Company policy does not permit time tracking outside configured office hours.');
  }

  // Target duration: Overtime sessions run until manually stopped (no forced cutoff)
  let sessionNotes = notes || '';

  if (isOvertimeSession) {
    if (!/\[Overtime\]/i.test(sessionNotes)) {
      sessionNotes = sessionNotes ? `[Overtime] ${sessionNotes}` : '[Overtime]';
    }
    // Overtime runs until manually stopped
  } else if (classificationResult.isOutsideHours && targetDurationMinutes && targetDurationMinutes > 0) {
    sessionNotes = sessionNotes
      ? `${sessionNotes} [Planned limit: ${targetDurationMinutes}m]`
      : `[Planned limit: ${targetDurationMinutes}m]`;
  }

  // 3. Execute atomic transaction to switch or start timer
  const result = await prisma.$transaction(async (tx: any) => {
    // A. Check for currently running timer
    const runningEntries = await tx.timeEntry.findMany({
      where: {
        userId,
        isRunning: true,
      },
      include: {
        project: {
          select: { id: true, name: true },
        },
      },
    });

    // If currently running on same project, return it
    const activeSameProject = runningEntries.find((e: any) => e.projectId === projectId);
    if (activeSameProject) {
      return { activeEntry: activeSameProject, previousStopped: null };
    }

    let previousStopped = null;

    // Stop any existing running entries
    for (const running of runningEntries) {
      const durationSeconds = Math.max(0, Math.round((now.getTime() - new Date(running.startedAt).getTime()) / 1000));
      previousStopped = await tx.timeEntry.update({
        where: { id: running.id },
        data: {
          stoppedAt: now,
          durationSeconds,
          isRunning: false,
        },
      });
    }

    // B. Create the new running timer
    const newEntry = await tx.timeEntry.create({
      data: {
        accountId: project.accountId,
        userId,
        projectId,
        clientId: project.clientId,
        startedAt: now,
        isRunning: true,
        durationSeconds: 0,
        description: sessionNotes || null,
      },
      include: {
        project: {
          select: { id: true, name: true },
        },
      },
    });

    return { activeEntry: newEntry, previousStopped };
  });

  return result;
}

/**
 * Rule 2: Stop an active timer with duration calculation and validation.
 */
export async function stopProjectTimer({
  userId,
  timeEntryId,
  notes,
}: {
  userId: string;
  timeEntryId?: string;
  notes?: string;
}) {
  const now = new Date();

  // Find running entry
  const whereClause: {
    userId: string;
    isRunning: boolean;
    id?: string;
  } = {
    userId,
    isRunning: true,
  };

  if (timeEntryId) {
    whereClause.id = timeEntryId;
  }

  const runningEntry = await prisma.timeEntry.findFirst({
    where: whereClause,
    include: { project: true },
  });

  if (!runningEntry) {
    throw new Error('No active timer currently running.');
  }

  // Calculate accurate duration in seconds
  const startMs = new Date(runningEntry.startedAt).getTime();
  const nowMs = now.getTime();
  const rawDurationSeconds = Math.round((nowMs - startMs) / 1000);
  const durationSeconds = Math.max(0, rawDurationSeconds);

  const updatedEntry = await prisma.timeEntry.update({
    where: { id: runningEntry.id },
    data: {
      stoppedAt: now,
      durationSeconds,
      isRunning: false,
      description: notes !== undefined ? notes : runningEntry.description,
    },
    include: {
      project: {
        select: { id: true, name: true },
      },
    },
  });

  return updatedEntry;
}

/**
 * Retrieve the current active timer for an employee.
 */
export async function getActiveTimer(userId: string) {
  // First run any required cutoff check
  await enforceOfficeCutoffForUser(userId);

  return prisma.timeEntry.findFirst({
    where: {
      userId,
      isRunning: true,
    },
    include: {
      project: {
        select: { id: true, name: true, stage: true },
      },
    },
  });
}

/**
 * Decide whether a running entry must be auto-stopped at office closing time.
 * Returns the closing time string when the cutoff applies, otherwise null.
 */
function officeCutoffFor(entry: any, schedule: OfficeScheduleConfig, now: Date): string | null {
  const tz = schedule.timezone || 'Asia/Kolkata';
  // Overtime rule: timers marked [Overtime] run until manually stopped
  if (entry.description && /\[Overtime\]/i.test(entry.description)) return null;

  const openingTime = getOpeningTimeForDate(entry.startedAt, schedule);
  const closingTime = getClosingTimeForDate(entry.startedAt, schedule);
  const [openH, openM] = openingTime.split(':').map(Number);
  const [closeH, closeM] = closingTime.split(':').map(Number);
  const openMinutes = openH * 60 + openM;
  const closeMinutes = closeH * 60 + closeM;

  const startZoned = toZonedTime(entry.startedAt, tz);
  const startMinutes = startZoned.getHours() * 60 + startZoned.getMinutes();
  const startDayOfWeek = formatInTimeZone(entry.startedAt, tz, 'EEE').toUpperCase();
  const workingDays = (schedule.workingDays || 'MON,TUE,WED,THU,FRI').split(',').map((d) => d.trim().toUpperCase());

  const isNonWorkingDay = !workingDays.includes(startDayOfWeek);
  const isStartedAfterOfficeHours = isNonWorkingDay || (closeMinutes > openMinutes
    ? (startMinutes >= closeMinutes || startMinutes < openMinutes)
    : (startMinutes >= closeMinutes && startMinutes < openMinutes));
  // Timers started after hours run until manually stopped
  if (isStartedAfterOfficeHours) return null;

  // Never auto-stop a timer that was just started (under 60 seconds)
  const elapsedSeconds = Math.round((now.getTime() - new Date(entry.startedAt).getTime()) / 1000);
  if (elapsedSeconds < 60) return null;

  const currentZoned = toZonedTime(now, tz);
  const curMinutes = currentZoned.getHours() * 60 + currentZoned.getMinutes();
  const startMidnight = new Date(startZoned.getFullYear(), startZoned.getMonth(), startZoned.getDate()).getTime();
  const currentMidnight = new Date(currentZoned.getFullYear(), currentZoned.getMonth(), currentZoned.getDate()).getTime();
  const daysDiff = Math.max(0, Math.round((currentMidnight - startMidnight) / (24 * 60 * 60 * 1000)));

  const hasOfficeEnded = closeMinutes > openMinutes
    ? (daysDiff > 0 || curMinutes >= closeMinutes)
    : (daysDiff > 1 || (daysDiff === 1 && curMinutes >= closeMinutes) || (daysDiff === 0 && curMinutes >= closeMinutes && curMinutes < openMinutes));

  return hasOfficeEnded ? closingTime : null;
}

async function applyOfficeCutoffs(entries: any[], schedule: OfficeScheduleConfig, now: Date): Promise<number> {
  let processed = 0;
  for (const entry of entries) {
    const closingTime = officeCutoffFor(entry, schedule, now);
    if (!closingTime) continue;

    // Paused time never counts; a paused entry ends at the moment it was paused
    const durationSeconds = Math.max(1, computeActiveSeconds(entry, now));
    const result = await prisma.timeEntry.updateMany({
      where: { id: entry.id, isRunning: true },
      data: {
        isRunning: false,
        stoppedAt: entry.pausedAt ? new Date(entry.pausedAt) : now,
        durationSeconds,
        pausedAt: null,
        description: (entry.description ? entry.description + ' ' : '') + `[Auto-stopped: Office hours ended at ${closingTime}]`,
      },
    });
    if (result.count === 0) continue;

    await logAuditEvent({
      userId: entry.userId,
      accountId: entry.accountId,
      action: 'TIMER_AUTO_CUTOFF',
      targetEntity: 'TimeEntry',
      targetId: entry.id,
      mandatoryReason: `Timer automatically stopped at office end time (${closingTime}) under policy rules.`,
      details: { userId: entry.userId, timeEntryId: entry.id, closingTime },
    });
    processed++;
  }
  return processed;
}

/**
 * Rule 3: Enforce office closing auto-cutoffs for a specific user if applicable.
 * - When autoCutoffEnabled is true, active timers started during regular office hours
 *   are automatically stopped when the office closing time is reached.
 * - Overtime timers (marked with [Overtime] or started after hours) run until manually stopped!
 */
export async function enforceOfficeCutoffForUser(userId: string, accountId?: string) {
  const runningEntries = await prisma.timeEntry.findMany({
    where: { userId, isRunning: true },
  });
  if (runningEntries.length === 0) return;

  const schedule = await getOfficeSchedule(accountId || runningEntries[0].accountId);
  // If checkbox is NOT checked, let the timer run until it is stopped manually!
  if (!schedule.autoCutoffEnabled) return;

  await applyOfficeCutoffs(runningEntries, schedule, new Date());
}

/**
 * Rule: Global cron / scheduled worker to enforce office closing cutoff across all active timers,
 * using each account's own office schedule.
 */
export async function enforceGlobalOfficeCutoffs() {
  let processedCount = 0;
  const now = new Date();
  for (const accountId of await listAccountIds()) {
    const schedule = await getOfficeSchedule(accountId);
    if (!schedule.autoCutoffEnabled) continue;
    const runningEntries = await prisma.timeEntry.findMany({
      where: { accountId, isRunning: true },
    });
    if (runningEntries.length === 0) continue;
    processedCount += await applyOfficeCutoffs(runningEntries, schedule, now);
  }
  return { processed: processedCount };
}
