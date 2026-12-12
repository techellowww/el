import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { runningTimerHolder } from "@/services/browserSession";

export const dynamic = "force-dynamic";

// GET /api/auth/session-status -> who is signed in on this browser and whether their timer is running.
// Used by the sign-in page to warn before a second person signs in on a browser with a running timer.
export async function GET(request: Request) {
  const session = await getSessionUser(request).catch(() => null);
  if (!session) return NextResponse.json({ signedIn: false });
  const user = await prisma.user.findUnique({ where: { id: session.userId }, select: { name: true, displayName: true } });
  const holder = await runningTimerHolder(session.userId);
  return NextResponse.json({
    signedIn: true,
    name: user?.displayName || user?.name || "",
    timerRunning: Boolean(holder),
  });
}
