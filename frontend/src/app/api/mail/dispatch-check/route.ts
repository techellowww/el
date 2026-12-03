import { NextRequest, NextResponse } from 'next/server';
import {
  processScheduledEmailDispatch,
  processScheduledEmailDispatchForAllAccounts,
} from '@/lib/server/emailService';
import { getSessionUser } from '@/lib/auth/session';
import { isInternalRequest } from '@/lib/auth/token';

/**
 * GET or POST /api/mail/dispatch-check — check the scheduled report for the caller's account and send it if due.
 * - Signed-in users: their own account only (forcing a send requires ADMIN).
 * - Internal scheduler (x-internal-secret / Bearer): every account.
 */
async function handle(req: NextRequest, forceRequested: boolean) {
  if (isInternalRequest(req)) {
    const results = await processScheduledEmailDispatchForAllAccounts();
    return NextResponse.json({ success: true, results });
  }
  const session = await getSessionUser(req);
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const force = forceRequested && session.role === 'ADMIN';
  const result = await processScheduledEmailDispatch({ accountId: session.accountId, force });
  return NextResponse.json({ success: true, ...result });
}

export async function GET(req: NextRequest) {
  try {
    const url = new URL(req.url);
    return await handle(req, url.searchParams.get('force') === 'true');
  } catch (err: any) {
    console.error('[API /api/mail/dispatch-check error]:', err);
    return NextResponse.json({ success: false, error: 'Dispatch check failed' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    return await handle(req, body?.force === true);
  } catch (err: any) {
    console.error('[API /api/mail/dispatch-check error]:', err);
    return NextResponse.json({ success: false, error: 'Dispatch check failed' }, { status: 500 });
  }
}
