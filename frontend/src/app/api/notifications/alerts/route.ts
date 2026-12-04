import { NextResponse } from "next/server";
import { requireSession } from "@/lib/api";
import {
  getFailedNotificationAlerts,
  retryFailedNotifications,
  dismissFailedNotifications,
} from "@/services/notificationService";

export async function GET(request: Request) {
  const session = await requireSession(request, { admin: true });
  if (session instanceof NextResponse) return session;

  try {
    const alerts = await getFailedNotificationAlerts(session.accountId);
    return NextResponse.json({ alerts });
  } catch (err: any) {
    return NextResponse.json({ alerts: [] });
  }
}

export async function POST(request: Request) {
  const session = await requireSession(request, { admin: true });
  if (session instanceof NextResponse) return session;

  try {
    const body = await request.json().catch(() => ({}));
    const action = body?.action || "retry";

    if (action === "dismiss") {
      const result = await dismissFailedNotifications(session.accountId);
      return NextResponse.json({ success: true, ...result, alerts: [] });
    } else {
      const result = await retryFailedNotifications(session.accountId);
      const remainingAlerts = await getFailedNotificationAlerts(session.accountId);
      return NextResponse.json({ success: true, ...result, alerts: remainingAlerts });
    }
  } catch (err: any) {
    console.error("[POST /api/notifications/alerts error]:", err);
    return NextResponse.json(
      { error: err?.message || "Failed to process notification alerts action" },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  const session = await requireSession(request, { admin: true });
  if (session instanceof NextResponse) return session;

  try {
    const result = await dismissFailedNotifications(session.accountId);
    return NextResponse.json({ success: true, ...result, alerts: [] });
  } catch (err: any) {
    console.error("[DELETE /api/notifications/alerts error]:", err);
    return NextResponse.json(
      { error: err?.message || "Failed to dismiss notification alerts" },
      { status: 500 }
    );
  }
}


