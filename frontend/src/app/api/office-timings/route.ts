import { NextResponse } from 'next/server';
import { requireSession } from "@/lib/api";
import { logAuditEvent } from '@/services/audit';
import { findAccountSetting, upsertAccountSetting } from '@/services/accountSettings';
import { invalidateOfficeScheduleCache } from '@/services/timerEngine';

export const dynamic = "force-dynamic";

const WEEK_DAYS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];

// Office Timings Route - auto-cutoff supported
export async function GET(request?: Request) {
  try {
    const session = await requireSession(request);
    if (session instanceof NextResponse) return session;
    // Each account has its own office schedule
    const schedule = await findAccountSetting('schedule', session.accountId);
    return NextResponse.json({ schedule });
  } catch (error) {
    console.error('Error fetching office schedule:', error);
    return NextResponse.json({ error: 'Failed to retrieve office schedule' }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const session = await requireSession(request);
    if (session instanceof NextResponse) return session;
    if (session.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Forbidden: Admin access required' }, { status: 403 });
    }
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'The request is not valid. Refresh the page and try again.' }, { status: 400 });
    }

    // Fields that are not sent keep their saved value (they used to fall back to the defaults)
    const saved: any = (await findAccountSetting('schedule', session.accountId).catch(() => null)) || {};
    const {
      openingTime = saved.openingTime || '09:00',
      closingTime = saved.closingTime || '18:00',
      workingDays: requestedDays = saved.workingDays || WEEK_DAYS.join(','),
      timezone = saved.timezone || 'Asia/Kolkata',
      allowOutsideHours = saved.allowOutsideHours ?? true,
      autoCutoffEnabled = saved.autoCutoffEnabled ?? true,
      dayTimings = saved.dayTimings ?? null,
    } = body;

    // Days left out of workingDays are weekly days off: timers started on them count as overtime
    const requested = String(requestedDays).toUpperCase().split(',').map((d) => d.trim());
    const workingDays = WEEK_DAYS.filter((d) => requested.includes(d)).join(',');
    if (!workingDays) {
      return NextResponse.json({ error: 'At least one day of the week must be a working day.' }, { status: 400 });
    }
    // Saved values feed every timer and cutoff calculation: an invalid time or timezone would break them
    const isClock = (t: unknown) => typeof t === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
    if ((openingTime && !isClock(openingTime)) || (closingTime && !isClock(closingTime))) {
      return NextResponse.json({ error: 'Opening and closing times must be in HH:MM (24-hour) format.' }, { status: 400 });
    }
    if (timezone) {
      try {
        new Intl.DateTimeFormat('en-US', { timeZone: String(timezone) });
      } catch {
        return NextResponse.json({ error: `Unknown timezone: ${String(timezone).slice(0, 60)}` }, { status: 400 });
      }
    }

    const serializedDayTimings = dayTimings
      ? typeof dayTimings === 'string'
        ? dayTimings
        : JSON.stringify(dayTimings)
      : null;

    const updated = await upsertAccountSetting('schedule', session.accountId, {
        openingTime: openingTime || '09:00',
        closingTime: closingTime || '18:00',
        workingDays,
        timezone: timezone || 'Asia/Kolkata',
        allowOutsideHours: allowOutsideHours ?? true,
        autoCutoffEnabled: autoCutoffEnabled ?? true,
        dayTimings: serializedDayTimings,
        updatedById: session?.userId || null,
    });

    invalidateOfficeScheduleCache(session.accountId);

    if (session?.userId) {
      try {
        await logAuditEvent({
          userId: session.userId,
          action: 'OFFICE_SCHEDULE_UPDATED',
          targetEntity: 'OfficeSchedule',
          targetId: updated.id,
          mandatoryReason: 'User updated office timings and auto-cutoff configuration',
          details: { openingTime, closingTime, workingDays, timezone, autoCutoffEnabled, dayTimings: serializedDayTimings },
        });
      } catch (auditErr) {
        console.warn('Audit log write skipped:', auditErr);
      }
    }

    return NextResponse.json({ success: true, schedule: updated });
  } catch (error: any) {
    console.error('Error updating office schedule:', error);
    return NextResponse.json({ error: 'Failed to update office schedule' }, { status: 500 });
  }
}
