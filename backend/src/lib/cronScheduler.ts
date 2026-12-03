import cron from 'node-cron';
import crypto from 'crypto';
import { cleanupOldScreenshots } from './screenshotGenerator';
import { resolveJwtSecret } from './jwtSecret';

let isSchedulerInitialized = false;

/**
 * Secret for server-to-server calls into the Next.js app. Must match the frontend's getInternalApiSecret():
 * INTERNAL_API_SECRET / CRON_SECRET if set, otherwise HMAC-SHA256(JWT_SECRET, "el-internal-api-v1").
 */
function getInternalApiSecret(): string | null {
  const explicit = process.env.INTERNAL_API_SECRET || process.env.CRON_SECRET;
  if (explicit && explicit.trim()) return explicit.trim();
  const jwtSecret = resolveJwtSecret();
  if (!jwtSecret) return null;
  return crypto.createHmac('sha256', jwtSecret).update('el-internal-api-v1').digest('hex');
}

let lastBackgroundWarning = 0;

/**
 * One tick of the app's background work. All of it runs inside the Next.js app (single source of truth):
 * heartbeat-timeout finalization of timers, per-account office closing cutoffs (pause-aware),
 * per-account scheduled report emails, proposal/invoice reminders, retainer warnings and the email queue.
 */
async function runAppBackgroundJobs() {
  const secret = getInternalApiSecret();
  if (!secret) {
    if (Date.now() - lastBackgroundWarning > 10 * 60 * 1000) {
      lastBackgroundWarning = Date.now();
      console.warn('[Scheduler] JWT_SECRET / INTERNAL_API_SECRET is not set: background jobs cannot be authorized.');
    }
    return;
  }
  const clientUrl = process.env.CLIENT_URL || process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';
  try {
    const res = await fetch(`${clientUrl}/api/background/run`, {
      method: 'POST',
      headers: { 'x-internal-secret': secret },
    });
    if (!res.ok && Date.now() - lastBackgroundWarning > 10 * 60 * 1000) {
      lastBackgroundWarning = Date.now();
      console.warn(`[Scheduler] Background run returned HTTP ${res.status}`);
    }
  } catch (err: any) {
    if (Date.now() - lastBackgroundWarning > 10 * 60 * 1000) {
      lastBackgroundWarning = Date.now();
      console.warn('[Scheduler] Background run request failed:', err?.message);
    }
  }
}

export function initBackgroundScheduler() {
  if (isSchedulerInitialized) return;
  isSchedulerInitialized = true;

  console.log('⏰ Initializing EL App background worker & scheduler...');

  // 1. Timers (stale heartbeat + office cutoff), report emails and ClientHub jobs: every minute
  cron.schedule('* * * * *', () => {
    runAppBackgroundJobs();
  });

  // 2. Screenshot retention cleanup every hour.
  // (Screenshots are only ever captured from the employee's real shared screen in the browser;
  //  the server no longer generates placeholder images.)
  cron.schedule('0 * * * *', async () => {
    try {
      const res = await cleanupOldScreenshots();
      if (res.deletedCount > 0) {
        console.log(`🧹 [Scheduler] Retention cleanup deleted ${res.deletedCount} old screenshots.`);
      }
    } catch (err) {
      console.error('[Scheduler] Screenshot retention cleanup failed:', err);
    }
  });

  // Run cleanup once on startup as well
  cleanupOldScreenshots().catch((err) => console.error('[Startup] Cleanup error:', err));

  console.log('✅ Background scheduler registered.');
}
