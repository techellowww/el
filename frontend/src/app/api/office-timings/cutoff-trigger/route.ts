import { NextResponse } from 'next/server';
import { requireSession } from "@/lib/api";
import { enforceGlobalOfficeCutoffs } from '@/services/timerEngine';

export async function POST(request: Request) {
  try {
    const session = await requireSession(request);
    if (session instanceof NextResponse) return session;
    if (session.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Forbidden: Admin access required' }, { status: 403 });
    }
    const result = await enforceGlobalOfficeCutoffs();
    return NextResponse.json({
      success: true,
      message: `Office cutoff evaluation complete. Auto-stopped ${result.processed} active timers exceeding closing time.`,
      processed: result.processed,
    });
  } catch (error) {
    console.error('Error enforcing cutoff:', error);
    return NextResponse.json({ error: 'Failed to trigger office closing cutoff.' }, { status: 500 });
  }
}
