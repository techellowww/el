import { NextResponse } from 'next/server';
import { requireSession } from "@/lib/api";
import { logAuditEvent } from '@/services/audit';
import { findAccountSetting, upsertAccountSetting } from '@/services/accountSettings';
import { invalidateOfficeScheduleCache } from '@/services/timerEngine';

export const dynamic = "force-dynamic";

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
    const body = await request.json().catch(() => ({}));

    const {
      openingTime = '09:00',
      closingTime = '18:00',
      workingDays = 'MON,TUE,WED,THU,FRI,SAT,SUN',
      timezone = 'Asia/Kolkata',
      allowOutsideHours = true,
      autoCutoffEnabled = true,
      dayTimings,
    } = body;

    const serializedDayTimings = dayTimings
      ? typeof dayTimings === 'string'
        ? dayTimings
        : JSON.stringify(dayTimings)
      : null;

    const updated = await upsertAccountSetting('schedule', session.accountId, {
        openingTime: openingTime || '09:00',
        closingTime: closingTime || '18:00',
        workingDays: workingDays || 'MON,TUE,WED,THU,FRI,SAT,SUN',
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
