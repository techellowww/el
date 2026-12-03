import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import { isInternalRequest } from "@/lib/auth/token";
import { runClientHubBackgroundJobs } from "@/lib/server/backgroundJobs";
import { finalizeStaleTimers, enforceGlobalOfficeCutoffs } from "@/services/timerEngine";
import { processScheduledEmailDispatchForAllAccounts } from "@/lib/server/emailService";

export const dynamic = "force-dynamic";

/**
 * Allowed callers:
 *  - the backend scheduler / an external cron, authenticated with the internal API secret
 *    (header `x-internal-secret: <secret>` or `Authorization: Bearer <secret>`; CRON_SECRET is accepted too);
 *  - a signed-in ADMIN (manual trigger).
 */
async function authorizeBackgroundTrigger(request: Request) {
  if (isInternalRequest(request)) return null;
  const session = await getSessionUser(request);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (session.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden: Admin access required" }, { status: 403 });
  }
  return null;
}

async function runAll() {
  const summary: Record<string, unknown> = {};
  // Timers: heartbeat-timeout finalization, then office closing-time cutoffs (pause-aware, per account)
  try {
    summary.staleTimers = await finalizeStaleTimers();
  } catch (err: any) {
    summary.staleTimersError = err?.message;
  }
  try {
    summary.officeCutoffs = await enforceGlobalOfficeCutoffs();
  } catch (err: any) {
    summary.officeCutoffsError = err?.message;
  }
  // Scheduled report emails, each account with its own settings and data
  try {
    summary.reportEmails = await processScheduledEmailDispatchForAllAccounts();
  } catch (err: any) {
    summary.reportEmailsError = err?.message;
  }
  summary.clientHub = await runClientHubBackgroundJobs();
  return summary;
}

// POST or GET /api/background/run
export async function POST(request: Request) {
  const authErr = await authorizeBackgroundTrigger(request);
  if (authErr) return authErr;
  try {
    const summary = await runAll();
    return NextResponse.json({ success: true, summary });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function GET(request: Request) {
  return POST(request);
}
