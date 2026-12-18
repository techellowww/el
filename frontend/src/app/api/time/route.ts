import { NextResponse } from "next/server";
import { requireSession } from "@/lib/api";
import { requireProjectAccess } from "@/lib/auth/access";
import { prisma } from "@/lib/prisma";
import {
  enforceOfficeCutoffForUser,
  getOfficeSchedule,
  evaluateTimeClassification,
  finalizeStaleTimers,
  computeActiveSeconds,
  getUserTrackedSecondsForDay,
  startOfDayInTimeZone,
  TIMER_STALE_AFTER_MS,
  TIMER_HEARTBEAT_INTERVAL_MS,
} from "@/services/timerEngine";
import { findAccountSetting } from "@/services/accountSettings";

const MAX_TRACKED_SECONDS_PER_DAY = 86400;

const TIMER_INCLUDE = {
  project: { select: { id: true, name: true } },
  subProject: { select: { id: true, name: true } },
  client: { select: { id: true, name: true, company: true } },
} as const;

function serializeSchedule(schedule: any) {
  return schedule
    ? {
        autoCutoffEnabled: schedule.autoCutoffEnabled,
        closingTime: schedule.closingTime,
        openingTime: schedule.openingTime,
        workingDays: schedule.workingDays,
        timezone: schedule.timezone,
        allowOutsideHours: schedule.allowOutsideHours,
        dayTimings: schedule.dayTimings,
      }
    : null;
}

function serializeScreenshotSetting(setting: any) {
  if (!setting) return null;
  let notice = setting.consentNotice;
  // The consent notice column also carries the backup configuration as JSON; only expose the notice text
  if (typeof notice === "string" && notice.trim().startsWith("{")) {
    try {
      notice = JSON.parse(notice).notice || "";
    } catch {}
  }
  return {
    enabled: setting.enabled,
    intervalMinutes: setting.intervalMinutes,
    requireConsent: setting.requireConsent,
    consentNotice: notice,
  };
}

/** Timer payload sent to the browser; includes pause state and server clock for drift correction. */
function serializeTimer(entry: any) {
  if (!entry) return null;
  return {
    ...entry,
    pausedAt: entry.pausedAt || null,
    pausedSeconds: entry.pausedSeconds || 0,
    activeSeconds: computeActiveSeconds(entry, new Date()),
  };
}

// Abandoned timers of the whole account are also closed here (at most once a minute per account), so they
// stop after 3 minutes without a heartbeat even when the background scheduler is not running.
const lastAccountSweep = new Map<string, number>();
async function sweepAccountStaleTimers(accountId: string) {
  const now = Date.now();
  if ((lastAccountSweep.get(accountId) || 0) > now - 60_000) return;
  lastAccountSweep.set(accountId, now);
  await finalizeStaleTimers({ accountId }).catch((err) => console.error("Stale timer sweep failed:", err));
}

async function loadUserState(session: { userId: string; accountId: string }) {
  // Stale heartbeats and office closing are evaluated before any state is reported, so the client never
  // sees a timer the server already considers finished.
  await finalizeStaleTimers({ userId: session.userId });
  await sweepAccountStaleTimers(session.accountId);
  try {
    await enforceOfficeCutoffForUser(session.userId, session.accountId);
  } catch (cutoffErr) {
    console.error("Error evaluating office cutoff:", cutoffErr);
  }
  return prisma.timeEntry.findFirst({
    where: { accountId: session.accountId, userId: session.userId, isRunning: true },
    include: TIMER_INCLUDE,
  });
}

/**
 * A running timer belongs to the device (browser) that started it: only that device may stop, pause or
 * resume it. Other signed-in devices of the same user just see it. Old entries without a device are open to any.
 * If the owning device disappears, the server ends the session itself once its heartbeats stop.
 */
function isOtherDevice(running: { deviceId?: string | null }, deviceId: unknown): boolean {
  return Boolean(running.deviceId) && running.deviceId !== deviceId;
}

const OTHER_DEVICE_ERROR =
  "This timer was started on another device. It can only be stopped from that device.";

function otherDeviceResponse(running: any) {
  return NextResponse.json(
    { error: OTHER_DEVICE_ERROR, otherDevice: true, activeTimer: serializeTimer(running) },
    { status: 403 }
  );
}

// GET /api/time
/** Most entries one Time Sheet request returns (newest first). */
const TIME_LIST_LIMIT = 2000;

export async function GET(request: Request) {
  const session = await requireSession(request);
  if (session instanceof NextResponse) return session;

  const { searchParams } = new URL(request.url);
  const requestedUserId = searchParams.get("userId");
  const projectId = searchParams.get("projectId");
  const startDate = searchParams.get("startDate");
  const endDate = searchParams.get("endDate");
  const allDates = searchParams.get("allDates") === "true";

  const [activeTimer, schedule, screenshotSetting] = await Promise.all([
    loadUserState(session),
    getOfficeSchedule(session.accountId).catch(() => null),
    findAccountSetting("screenshot", session.accountId).catch(() => null),
  ]);
  const tz = schedule?.timezone || process.env.APP_TIMEZONE || "Asia/Kolkata";

  // Build query where clause for time entries
  const whereClause: any = {
    accountId: session.accountId,
    isRunning: false,
  };

  // Role-based visibility: employees only see their own data; admins see everyone or filter by employee
  if (session.role === "ADMIN") {
    if (requestedUserId && requestedUserId !== "all" && requestedUserId.trim() !== "") {
      whereClause.userId = requestedUserId.trim();
    }
  } else {
    whereClause.userId = session.userId;
  }

  if (projectId && projectId !== "all" && projectId.trim() !== "") {
    whereClause.projectId = projectId.trim();
  }

  // Date range filter, interpreted in the account's office timezone (not the server's local timezone)
  const dayStartFor = (ymd: string) => startOfDayInTimeZone(new Date(`${ymd}T12:00:00Z`), tz);
  if (startDate || endDate) {
    whereClause.startedAt = {};
    if (startDate) whereClause.startedAt.gte = dayStartFor(startDate);
    if (endDate) whereClause.startedAt.lte = new Date(dayStartFor(endDate).getTime() + 86400000 - 1);
  } else if (!allDates) {
    const todayStart = startOfDayInTimeZone(new Date(), tz);
    whereClause.startedAt = { gte: todayStart, lte: new Date(todayStart.getTime() + 86400000 - 1) };
  }

  const entries = await prisma.timeEntry.findMany({
    where: whereClause,
    orderBy: { startedAt: "desc" },
    take: TIME_LIST_LIMIT, // the Time Sheet pages through these and totals them
    include: {
      ...TIMER_INCLUDE,
      user: { select: { id: true, name: true, email: true, role: true } },
    },
  });

  return NextResponse.json({
    activeTimer: serializeTimer(activeTimer),
    entries,
    // More entries than the list holds: totals would be too low, so the Time Sheet says so
    truncated: entries.length >= TIME_LIST_LIMIT,
    isAdmin: session.role === "ADMIN",
    currentUserId: session.userId,
    serverNow: new Date().toISOString(),
    heartbeatIntervalMs: TIMER_HEARTBEAT_INTERVAL_MS,
    schedule: serializeSchedule(schedule),
    screenshotSetting: serializeScreenshotSetting(screenshotSetting),
  });
}

// POST /api/time
export async function POST(request: Request) {
  const session = await requireSession(request);
  if (session instanceof NextResponse) return session;

  let body: any = {};
  try {
    // sendBeacon (page unload) posts the same JSON body as a Blob
    body = JSON.parse((await request.text()) || "{}");
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }
  const { action, projectId, description, durationSeconds, startedAt, stoppedAt, deviceId } = body;

  // ACTION: HEARTBEAT - proves the tracking tab is still alive.
  // A running (un-paused) timer is only kept alive by the tab that holds the screen share (streamActive),
  // so an observer tab cannot keep an abandoned session counting. A paused timer is kept alive by any open tab
  // of the device that owns it; other devices never keep it alive, so a timer whose device is gone ends by itself.
  if (action === "HEARTBEAT") {
    const running = await loadUserState(session);
    if (!running) {
      return NextResponse.json({ ok: true, activeTimerId: null, activeTimer: null, serverNow: new Date().toISOString() });
    }
    const keepsAlive = !isOtherDevice(running, deviceId) && (Boolean(running.pausedAt) || body.streamActive === true);
    let updated = running;
    if (keepsAlive) {
      updated = await prisma.timeEntry.update({
        where: { id: running.id },
        data: { lastActivityAt: new Date() },
        include: TIMER_INCLUDE,
      });
    }
    return NextResponse.json({
      ok: true,
      activeTimerId: updated.id,
      activeTimer: serializeTimer(updated),
      acknowledged: keepsAlive,
      staleAfterMs: TIMER_STALE_AFTER_MS,
      serverNow: new Date().toISOString(),
    });
  }

  // ACTION: PAUSE - the tracking tab is unloading (refresh/close) or the screen share ended.
  if (action === "PAUSE") {
    const running = await loadUserState(session);
    if (!running) {
      return NextResponse.json({ entry: null, activeTimer: null, message: "No active running timer" });
    }
    if (isOtherDevice(running, deviceId)) return otherDeviceResponse(running);
    if (running.pausedAt) {
      return NextResponse.json({ entry: serializeTimer(running), activeTimer: serializeTimer(running) });
    }
    const now = new Date();
    let pauseAt = now;
    if (body.at) {
      const parsed = new Date(body.at);
      if (!isNaN(parsed.getTime()) && parsed <= now && parsed >= new Date(running.startedAt)) {
        pauseAt = parsed;
      }
    }
    const paused = await prisma.timeEntry.update({
      where: { id: running.id },
      data: { pausedAt: pauseAt, lastActivityAt: now },
      include: TIMER_INCLUDE,
    });
    return NextResponse.json({ entry: serializeTimer(paused), activeTimer: serializeTimer(paused) });
  }

  // ACTION: RESUME - only sent by the client after a screen share was successfully re-established.
  if (action === "RESUME") {
    if (body.screenShared !== true) {
      return NextResponse.json({ error: "Screen sharing must be active to resume the timer." }, { status: 400 });
    }
    const running = await loadUserState(session);
    if (!running) {
      return NextResponse.json({ error: "No paused timer to resume. It may have been stopped automatically." }, { status: 409 });
    }
    if (isOtherDevice(running, deviceId)) return otherDeviceResponse(running);
    if (!running.pausedAt) {
      return NextResponse.json({ entry: serializeTimer(running), activeTimer: serializeTimer(running) });
    }
    const now = new Date();
    const pausedFor = Math.max(0, Math.round((now.getTime() - new Date(running.pausedAt).getTime()) / 1000));
    const resumed = await prisma.timeEntry.update({
      where: { id: running.id },
      data: {
        pausedAt: null,
        pausedSeconds: (running.pausedSeconds || 0) + pausedFor,
        lastActivityAt: now,
      },
      include: TIMER_INCLUDE,
    });
    return NextResponse.json({ entry: serializeTimer(resumed), activeTimer: serializeTimer(resumed) });
  }

  // ACTION: STOP TIMER (Does not require projectId - stops current active user timer)
  if (action === "STOP") {
    const running = await loadUserState(session);

    if (!running) {
      // Already stopped (e.g. by heartbeat timeout or office cutoff): report it so the client can reconcile
      return NextResponse.json({ entry: null, alreadyStopped: true, message: "No active running timer" });
    }

    // Only the device that started the timer may stop it (this also covers the inactivity auto-cut)
    if (isOtherDevice(running, deviceId)) return otherDeviceResponse(running);

    const now = new Date();
    let effectiveStopTime = now;
    if (stoppedAt) {
      const parsedStop = new Date(stoppedAt);
      if (!isNaN(parsedStop.getTime()) && parsedStop <= now && parsedStop >= new Date(running.startedAt)) {
        effectiveStopTime = parsedStop;
      }
    }
    // A paused session ends at the moment it was paused
    if (running.pausedAt && new Date(running.pausedAt) < effectiveStopTime) {
      effectiveStopTime = new Date(running.pausedAt);
    }

    let elapsedSeconds = Math.max(1, computeActiveSeconds(running, effectiveStopTime));

    // Rule: No more than 24 hours in one (office-timezone) day - cap duration if exceeded
    const schedule = await getOfficeSchedule(session.accountId).catch(() => null);
    const existingSeconds = await getUserTrackedSecondsForDay({
      accountId: session.accountId,
      userId: session.userId,
      date: new Date(running.startedAt),
      timezone: schedule?.timezone || "Asia/Kolkata",
      excludeEntryId: running.id,
    });
    if (existingSeconds + elapsedSeconds > MAX_TRACKED_SECONDS_PER_DAY) {
      elapsedSeconds = Math.max(1, MAX_TRACKED_SECONDS_PER_DAY - existingSeconds);
    }

    let finalDesc = running.description;
    if (description && String(description).trim()) {
      const trimmed = String(description).trim();
      if (!finalDesc) {
        finalDesc = trimmed;
      } else if (!finalDesc.includes(trimmed)) {
        finalDesc = `${finalDesc} - ${trimmed}`;
      }
    }

    // Conditional update: a concurrent stop/finalize can never produce two different results
    const result = await prisma.timeEntry.updateMany({
      where: { id: running.id, isRunning: true },
      data: {
        isRunning: false,
        stoppedAt: effectiveStopTime,
        durationSeconds: elapsedSeconds,
        pausedAt: null,
        description: finalDesc,
      },
    });
    const stopped = await prisma.timeEntry.findUnique({ where: { id: running.id }, include: TIMER_INCLUDE });
    if (result.count === 0) {
      return NextResponse.json({ entry: stopped, alreadyStopped: true });
    }
    return NextResponse.json({ entry: stopped });
  }

  // START and MANUAL actions require a valid projectId
  if (!projectId) {
    return NextResponse.json({ error: "Project ID is required" }, { status: 400 });
  }

  const project = await prisma.project.findFirst({
    where: { id: projectId, accountId: session.accountId },
  });

  if (!project) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  let client;
  try {
    client = await requireProjectAccess(session, project);
  } catch {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }
  if (!project.isActive || !client.isActive) {
    return NextResponse.json({ error: "This project is inactive. Time cannot be tracked on it." }, { status: 400 });
  }

  // Optional task: it must belong to the chosen project
  const subProjectId: string | null = body.subProjectId || null;
  if (subProjectId) {
    const subTask = await prisma.subProject.findFirst({
      where: { id: String(subProjectId), projectId: project.id, accountId: session.accountId },
      select: { id: true },
    });
    if (!subTask) {
      return NextResponse.json({ error: "Task not found in this project" }, { status: 404 });
    }
  }

  // ACTION 1: START TIMER
  // The browser only sends START after the screen share was granted, so no record exists for a declined share.
  if (action === "START") {
    if (body.screenShared !== true) {
      return NextResponse.json(
        { error: "Screen sharing must be granted before the timer can start." },
        { status: 400 }
      );
    }

    await finalizeStaleTimers({ userId: session.userId });

    const [schedule, screenshotSetting] = await Promise.all([
      getOfficeSchedule(session.accountId).catch(() => null),
      findAccountSetting("screenshot", session.accountId).catch(() => null),
    ]);
    const classification = schedule ? evaluateTimeClassification(new Date(), schedule) : null;
    const isOvertime = Boolean(body.isOvertime || classification?.isOutsideHours);

    let finalDesc = (description || "").trim();
    if (isOvertime && !/\[Overtime\]/i.test(finalDesc)) {
      finalDesc = finalDesc ? `[Overtime] ${finalDesc}` : "[Overtime]";
    }

    // Rule: One running timer per person. A per-user advisory lock serializes concurrent START requests,
    // so parallel clicks or tabs can never create two running entries.
    const outcome = await prisma.$transaction(async (tx: any) => {
      await tx.$executeRawUnsafe("SELECT pg_advisory_xact_lock(hashtext($1))", `timer:${session.userId}`);
      const existingRunning = await tx.timeEntry.findFirst({
        where: { accountId: session.accountId, userId: session.userId, isRunning: true },
      });
      if (existingRunning) {
        return { conflict: true as const };
      }
      const now = new Date();
      const timer = await tx.timeEntry.create({
        data: {
          accountId: session.accountId,
          userId: session.userId,
          projectId: project.id,
          subProjectId,
          clientId: project.clientId,
          description: finalDesc || null,
          deviceId: deviceId || null,
          lastActivityAt: now,
          startedAt: now,
          isRunning: true,
          durationSeconds: 0,
          pausedSeconds: 0,
        },
        include: TIMER_INCLUDE,
      });
      return { conflict: false as const, timer };
    });

    if (outcome.conflict) {
      return NextResponse.json(
        { error: "You already have a running timer. Stop it before starting a new one." },
        { status: 400 }
      );
    }

    return NextResponse.json({
      timer: serializeTimer(outcome.timer),
      serverNow: new Date().toISOString(),
      schedule: serializeSchedule(schedule),
      screenshotSetting: serializeScreenshotSetting(screenshotSetting),
    });
  }

  // ACTION 3: MANUAL LOG
  if (action === "MANUAL") {
    const seconds = Number(durationSeconds);
    if (!Number.isInteger(seconds) || seconds <= 0) {
      return NextResponse.json(
        { error: "Valid duration in seconds is required" },
        { status: 400 }
      );
    }

    const now = new Date();
    const entryDate = startedAt ? new Date(startedAt) : new Date(now.getTime() - seconds * 1000);
    if (isNaN(entryDate.getTime())) {
      return NextResponse.json({ error: "Invalid start date" }, { status: 400 });
    }
    const entryEnd = new Date(entryDate.getTime() + seconds * 1000);

    // Time cannot be logged for the future
    if (entryEnd.getTime() > now.getTime() + 60 * 1000) {
      return NextResponse.json({ error: "Cannot log time that ends in the future" }, { status: 400 });
    }

    // Manual time may not overlap another entry of the same person (including a running timer).
    // Checked again under the per-person lock below, so the same entry sent twice at once is saved once.
    const overlapping = await prisma.timeEntry.findFirst({
      where: {
        accountId: session.accountId,
        userId: session.userId,
        startedAt: { lt: entryEnd },
        OR: [{ stoppedAt: { gt: entryDate } }, { isRunning: true }],
      },
      select: { id: true },
    });
    if (overlapping) {
      return NextResponse.json({ error: "This time overlaps an existing time entry" }, { status: 400 });
    }

    // Rule: No more than 24 hours in one (office-timezone) day
    const schedule = await getOfficeSchedule(session.accountId).catch(() => null);
    const existingSeconds = await getUserTrackedSecondsForDay({
      accountId: session.accountId,
      userId: session.userId,
      date: entryDate,
      timezone: schedule?.timezone || "Asia/Kolkata",
    });

    if (existingSeconds + seconds > MAX_TRACKED_SECONDS_PER_DAY) {
      return NextResponse.json(
        { error: "Cannot log more than 24 hours of time in a single day" },
        { status: 400 }
      );
    }

    const manualEntry = await prisma.$transaction(async (tx: any) => {
      await tx.$executeRawUnsafe("SELECT pg_advisory_xact_lock(hashtext($1))", `timer:${session.userId}`);
      const clash = await tx.timeEntry.findFirst({
        where: {
          accountId: session.accountId,
          userId: session.userId,
          startedAt: { lt: entryEnd },
          OR: [{ stoppedAt: { gt: entryDate } }, { isRunning: true }],
        },
        select: { id: true },
      });
      if (clash) return null;
      return tx.timeEntry.create({
      data: {
        accountId: session.accountId,
        userId: session.userId,
        projectId: project.id,
        subProjectId,
        clientId: project.clientId,
        description: description || null,
        startedAt: entryDate,
        stoppedAt: entryEnd,
        durationSeconds: seconds,
        isRunning: false,
      },
      include: TIMER_INCLUDE,
      });
    });
    if (!manualEntry) {
      return NextResponse.json({ error: "This time overlaps an existing time entry" }, { status: 400 });
    }

    return NextResponse.json({ entry: manualEntry });
  }

  return NextResponse.json({ error: "Invalid action" }, { status: 400 });
}
