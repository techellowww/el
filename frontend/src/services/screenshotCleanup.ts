import { prisma } from '@/lib/prisma';
import { backupScreenshotsToDrive, getScreenshotBackupConfig } from './screenshotBackupService';

export type CleanupResult = {
  deletedCount: number;
  backedUpCount: number;
  backupDrivePath?: string;
  cutoffDate: Date;
  retentionDays: number;
};

/**
 * Deletes one account's screenshots that are older than that account's retention period (default 30 days).
 * When auto-backup is on, the expiring screenshots are copied to the backup drive first.
 * `userId` is any user of the account (normally the Admin who asked); it decides which account is cleaned,
 * so one account can never delete another account's screenshots.
 */
export async function cleanupOldScreenshots({ userId }: { userId: string }): Promise<CleanupResult> {
  try {
    const owner = await prisma.user.findUnique({ where: { id: userId }, select: { accountId: true } });
    if (!owner?.accountId) return { deletedCount: 0, backedUpCount: 0, cutoffDate: new Date(), retentionDays: 30 };
    const accountScope = { user: { accountId: owner.accountId } };

    const backupConfig = await getScreenshotBackupConfig(userId);
    const retentionDays = backupConfig.retentionDays ?? 30;
    const cutoffDate = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000);

    let backedUpCount = 0;
    // With auto-backup on, only screenshots that were really copied are deleted; the rest wait for the next run
    let deletableIds: string[] | null = null;
    if (backupConfig.autoBackupEnabled) {
      deletableIds = [];
      const expiring = await prisma.screenshotRecord.findMany({
        where: { ...accountScope, capturedAt: { lt: cutoffDate }, imageUrl: { not: '' } },
        select: { id: true },
      });
      if (expiring.length > 0) {
        try {
          const backupRes = await backupScreenshotsToDrive({
            ids: expiring.map((s: any) => s.id),
            destinationPath: backupConfig.backupDrivePath,
            userId,
          });
          backedUpCount = backupRes.backedUpCount;
          if (backupRes.success) deletableIds = (backupRes.files || []).map((f) => f.id);
        } catch (backupErr) {
          console.error('[Screenshot cleanup] Backup before purge failed; nothing is deleted this time:', backupErr);
        }
      }
    }

    const result = await prisma.screenshotRecord.deleteMany({
      where: {
        ...accountScope,
        capturedAt: { lt: cutoffDate },
        // Records without an image have nothing to back up
        ...(deletableIds ? { OR: [{ id: { in: deletableIds } }, { imageUrl: '' }] } : {}),
      },
    });

    return { deletedCount: result.count, backedUpCount, backupDrivePath: backupConfig.backupDrivePath, cutoffDate, retentionDays };
  } catch (error) {
    console.error('[Screenshot cleanup] Failed:', error);
    return { deletedCount: 0, backedUpCount: 0, cutoffDate: new Date(), retentionDays: 30 };
  }
}

/** Runs the retention cleanup for every account, each with its own settings (used by the background job). */
export async function cleanupOldScreenshotsForAllAccounts(): Promise<number> {
  const accounts = await prisma.account.findMany({ select: { id: true } });
  let deleted = 0;
  for (const account of accounts) {
    const user = await prisma.user.findFirst({
      where: { accountId: account.id },
      orderBy: [{ role: 'asc' }, { createdAt: 'asc' }], // "ADMIN" sorts before "EMPLOYEE"
      select: { id: true },
    });
    if (!user) continue;
    deleted += (await cleanupOldScreenshots({ userId: user.id })).deletedCount;
  }
  return deleted;
}
