import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { verifyPassword, generateToken, setAuthCookie } from '@/lib/auth/requestAuth';
import { logAuditEvent } from '@/services/audit';
import { getSessionUser } from '@/lib/auth';
import { runningTimerHolder, timerRunningMessage } from '@/services/browserSession';
import bcrypt from 'bcryptjs';

const LOGIN_MAX_FAILURES = 5;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;

// Failed attempts for emails that have no account. The audit log needs an account, so these are kept in
// memory; without them an unknown email would never lock, which tells an attacker which emails exist.
const unknownEmailFailures = new Map<string, number[]>();
function unknownFailureCount(email: string): number {
  const since = Date.now() - LOGIN_WINDOW_MS;
  const recent = (unknownEmailFailures.get(email) || []).filter((t) => t >= since);
  if (recent.length) unknownEmailFailures.set(email, recent);
  else unknownEmailFailures.delete(email);
  return recent.length;
}
function recordUnknownFailure(email: string) {
  if (unknownEmailFailures.size > 10000) unknownEmailFailures.clear(); // bound memory under a flood
  unknownEmailFailures.set(email, [...(unknownEmailFailures.get(email) || []), Date.now()]);
}

// Checked when the email is unknown so the response takes as long as a real password check
let dummyHash: Promise<string> | null = null;
const getDummyHash = () => (dummyHash ??= bcrypt.hash(`unused-${Math.random()}`, 10));

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Email and password are required' }, { status: 400 });
    }
    const { email, password } = body;

    if (!email || !password) {
      return NextResponse.json(
        { error: 'Email and password are required' },
        { status: 400 }
      );
    }

    if (!process.env.DATABASE_URL && !process.env.POSTGRES_PRISMA_URL && !process.env.POSTGRES_URL) {
      return NextResponse.json(
        {
          error: 'DATABASE_URL is missing in deployment. Please add your PostgreSQL connection string in Vercel Project Settings > Environment Variables.',
        },
        { status: 500 }
      );
    }

    const normalizedEmail = String(email).toLowerCase().trim();
    const clientIp = (request.headers.get('x-forwarded-for') || '').split(',')[0].trim() || '127.0.0.1';

    // Brute-force protection (database-backed so it also works across serverless instances):
    // max LOGIN_MAX_FAILURES failed attempts per email within LOGIN_WINDOW_MS.
    const windowStart = new Date(Date.now() - LOGIN_WINDOW_MS);
    const recentFailures = await prisma.auditLog.count({
      where: { action: 'LOGIN_FAILED', entityType: 'LoginAttempt', entityId: normalizedEmail, createdAt: { gte: windowStart } },
    });
    if (recentFailures + unknownFailureCount(normalizedEmail) >= LOGIN_MAX_FAILURES) {
      return NextResponse.json(
        { error: 'Too many failed sign-in attempts. Please wait 15 minutes and try again.' },
        { status: 429 }
      );
    }

    // Email is unique per account only, so check every account that has this email
    const candidates = await prisma.user.findMany({
      where: { email: normalizedEmail },
      include: {
        account: {
          select: {
            id: true,
            name: true,
            logoUrl: true,
            currency: true,
          },
        },
      },
    });

    let user: (typeof candidates)[number] | null = null;
    for (const candidate of candidates) {
      if (await verifyPassword(password, candidate.passwordHash)) {
        user = candidate;
        break;
      }
    }

    if (candidates.length === 0) {
      await verifyPassword(password, await getDummyHash());
      recordUnknownFailure(normalizedEmail);
    }

    if (!user) {
      // Record the failure against each account that owns this email (unknown emails are counted in memory above)
      for (const candidate of candidates) {
        await prisma.auditLog.create({
          data: {
            accountId: candidate.accountId,
            userId: candidate.id,
            action: 'LOGIN_FAILED',
            entityType: 'LoginAttempt',
            entityId: normalizedEmail,
            ipAddress: clientIp,
          },
        }).catch(() => null);
      }
      return NextResponse.json(
        { error: 'Invalid email or password' },
        { status: 401 }
      );
    }

    // Only reveal the deactivated state after the correct password was supplied (prevents account enumeration)
    if (!user.isActive) {
      return NextResponse.json(
        { error: 'Your account has been deactivated. Please contact an administrator.' },
        { status: 403 }
      );
    }

    // One person per browser while a timer runs: a different person may not sign in on top of a running timer
    const current = await getSessionUser(request).catch(() => null);
    if (current && current.userId !== user.id) {
      const holder = await runningTimerHolder(current.userId);
      if (holder) {
        return NextResponse.json(
          { error: timerRunningMessage(holder), code: 'TIMER_RUNNING_FOR_OTHER_USER' },
          { status: 409 }
        );
      }
    }

    // Ensure profile fields are present even if cached schema differs
    if (user.displayName === undefined) {
      try {
        const rows: any = await prisma.$queryRawUnsafe(
          `SELECT "displayName", "title", "phone", "avatarUrl", "timezone", "bio", "department", "employeeId" FROM clienthub.ch_users WHERE id = $1`,
          user.id
        );
        if (rows && rows[0]) {
          Object.assign(user, rows[0]);
        }
      } catch {}
    }

    const payload = {
      id: user.id,
      userId: user.id,
      accountId: user.accountId,
      email: user.email,
      name: user.name,
      displayName: user.displayName,
      title: user.title,
      phone: user.phone,
      avatarUrl: user.avatarUrl,
      timezone: user.timezone,
      bio: user.bio,
      department: user.department,
      employeeId: user.employeeId,
      role: user.role as 'ADMIN' | 'EMPLOYEE',
      account: user.account
        ? {
            id: user.account.id,
            name: user.account.name,
            logoUrl: user.account.logoUrl,
            currency: user.account.currency,
          }
        : undefined,
    };

    const token = generateToken(payload as any, user.passwordHash);

    try {
      await logAuditEvent({
        userId: user.id,
        action: 'USER_LOGIN',
        targetEntity: 'User',
        targetId: user.id,
        mandatoryReason: 'User authenticated successfully',
        details: { email: user.email, role: user.role },
        ipAddress: clientIp,
      });
    } catch {
      // Audit log soft fail if schema differences
    }

    const response = NextResponse.json({
      success: true,
      user: payload,
    });

    setAuthCookie(response, token);
    return response;
  } catch (error: any) {
    console.error('Login error:', error);
    let errorMessage = error?.message || 'An unexpected server error occurred during login.';
    if (errorMessage.includes('does not exist') || errorMessage.includes('relation') || error?.code === 'P2021') {
      errorMessage = 'Database tables have not been created yet. The next deployment will automatically create and seed all tables!';
    }
    // Internal details stay in the server log
    return NextResponse.json({ error: errorMessage === error?.message ? 'Sign-in failed because of a server error. Please try again.' : errorMessage }, { status: 500 });
  }
}
