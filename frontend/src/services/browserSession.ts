import { prisma } from "@/lib/prisma";
import { finalizeStaleTimers } from "@/services/timerEngine";

/**
 * One browser holds one sign-in. While the signed-in person has a timer running, nobody else may sign in
 * on the same browser, otherwise their open tabs would silently start acting for the new person.
 * Returns the name of the person whose timer is running, or null. Abandoned timers (no heartbeat for
 * 3 minutes) are closed first so they never block anyone.
 */
export async function runningTimerHolder(userId: string): Promise<string | null> {
  await finalizeStaleTimers({ userId }).catch(() => null);
  const entry = await prisma.timeEntry.findFirst({
    where: { userId, isRunning: true },
    select: { id: true, user: { select: { name: true, displayName: true } } },
  });
  if (!entry) return null;
  return entry.user?.displayName || entry.user?.name || "Another person";
}

export function timerRunningMessage(name: string): string {
  return `${name} is signed in on this browser and their timer is running. Stop that timer (or sign out as ${name}) first, then sign in.`;
}
