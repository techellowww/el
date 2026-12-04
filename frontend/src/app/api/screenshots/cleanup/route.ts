import { NextResponse } from 'next/server';
import { requireSession } from "@/lib/api";
import { cleanupOldScreenshots } from '@/services/screenshotCleanup';

export async function POST(request: Request) {
  try {
    const user = await requireSession(request, { admin: true });
    if (user instanceof NextResponse) return user;

    // Only this Admin's account is cleaned
    const result = await cleanupOldScreenshots({ userId: user.userId });
    const backupMsg = result.backedUpCount > 0 ? ` (Auto-backed up ${result.backedUpCount} screenshot(s) to Drive: ${result.backupDrivePath})` : '';
    return NextResponse.json({
      success: true,
      message: `Retention cleanup completed. Purged ${result.deletedCount} screenshots older than ${result.retentionDays} days.${backupMsg}`,
      deletedCount: result.deletedCount,
      backedUpCount: result.backedUpCount,
      backupDrivePath: result.backupDrivePath,
      retentionDays: result.retentionDays,
      cutoffDate: result.cutoffDate,
    });
  } catch (error) {
    console.error('Error running screenshot cleanup:', error);
    return NextResponse.json({ error: 'Failed to run screenshot cleanup' }, { status: 500 });
  }
}
