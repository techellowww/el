import { NextResponse } from 'next/server';
import { requireSession } from "@/lib/api";
import {
  backupScreenshotsToDrive,
  getScreenshotBackupConfig,
  getDefaultBackupDrivePath,
  getAgencyName,
} from '@/services/screenshotBackupService';

export async function GET(request: Request) {
  try {
    const user = await requireSession(request, { admin: true });
    if (user instanceof NextResponse) return user;

    const agencyName = await getAgencyName(user.userId);
    const defaultDrivePath = getDefaultBackupDrivePath(agencyName);
    const config = await getScreenshotBackupConfig(user.userId);
    return NextResponse.json({
      config: {
        autoBackupEnabled: config.autoBackupEnabled,
        backupDrivePath: config.backupDrivePath || defaultDrivePath,
        retentionDays: config.retentionDays,
      },
    });
  } catch (error) {
    console.error('Error fetching backup config:', error);
    return NextResponse.json({ error: 'Failed to retrieve backup config' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireSession(request, { admin: true });
    if (user instanceof NextResponse) return user;

    const body = await request.json().catch(() => ({}));
    const { ids, projectId, startDate, endDate, destinationPath } = body;

    const result = await backupScreenshotsToDrive({
      ids: Array.isArray(ids) ? ids : undefined,
      projectId: projectId || undefined,
      startDate: startDate || undefined,
      endDate: endDate || undefined,
      destinationPath: destinationPath || undefined,
      userId: user.userId,
    });

    return NextResponse.json({
      success: true,
      backedUpCount: result.backedUpCount,
      totalBytes: result.totalBytes,
      destinationPath: result.destinationPath,
      projectFolders: result.projectFolders,
      files: result.files,
      message: result.message,
      isServerless: result.isServerless,
      fallbackUsed: result.fallbackUsed,
    });
  } catch (error: any) {
    console.error('Error executing screenshot backup:', error);
    return NextResponse.json(
      { error: error?.message || 'Failed to execute screenshot backup to Drive' },
      { status: 500 }
    );
  }
}

