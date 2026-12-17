import { NextResponse } from "next/server";
import { jsonError, requireSession } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { userCanManageCalendar } from "@/lib/auth/access";
import { notifyEventAttendees } from "@/services/calendarService";
import { isPastDay } from "@/services/pastDates";
import { startHasPassed } from "@/lib/meetingTimes";

async function loadEditableEvent(request: Request, params: Promise<{ id: string }>) {
  const session = await requireSession(request);
  if (session instanceof NextResponse) return { error: session } as const;
  const { id } = await params;
  const event = await prisma.event.findFirst({
    where: { id, accountId: session.accountId },
  });
  if (!event) {
    return { error: jsonError("Event not found", 404) } as const;
  }
  if (!(await userCanManageCalendar(session))) {
    return { error: jsonError("You don't have calendar access. Ask an admin to allow you to change meetings.", 403) } as const;
  }
  if (session.role !== "ADMIN" && event.createdById !== session.userId) {
    return { error: jsonError("Forbidden: You can only change your own events", 403) } as const;
  }
  return { session, event } as const;
}

// PUT /api/events/:id -> update title, description, time or meeting link; attendees get an updated .ics
export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const loaded = await loadEditableEvent(request, params);
  if ("error" in loaded) return loaded.error;
  const { session, event } = loaded;

  const body = await request.json().catch(() => ({}));
  const data: Record<string, unknown> = {};

  if (body.title !== undefined) {
    const title = typeof body.title === "string" ? body.title.trim() : "";
    if (!title) return NextResponse.json({ error: "Event title is required." }, { status: 400 });
    data.title = title;
  }
  if (body.description !== undefined) {
    data.description = typeof body.description === "string" && body.description.trim() ? body.description.trim() : null;
  }
  if (body.locationUrl !== undefined) {
    let link = typeof body.locationUrl === "string" ? body.locationUrl.trim() : "";
    if (link && !/^https?:\/\//i.test(link) && link.includes(".")) link = `https://${link}`;
    if (link && !/^https?:\/\//i.test(link)) {
      return NextResponse.json({ error: "Meeting link must be a web address." }, { status: 400 });
    }
    data.locationUrl = link || null;
  }
  const start = body.startTime !== undefined ? new Date(body.startTime) : event.startTime;
  const end = body.endTime !== undefined ? new Date(body.endTime) : event.endTime;
  if (isNaN(start.getTime()) || isNaN(end.getTime()) || end <= start) {
    return NextResponse.json({ error: "Invalid start or end time. End time must be after start time." }, { status: 400 });
  }
  if (body.startTime !== undefined && (await isPastDay(session.accountId, start, event.startTime))) {
    return NextResponse.json({ error: "A meeting cannot be moved to a past date." }, { status: 400 });
  }
  // The form works in whole minutes, so seconds do not count as a change
  const minuteOf = (d: Date) => Math.floor(d.getTime() / 60_000);
  if (minuteOf(start) !== minuteOf(event.startTime) && startHasPassed(start)) {
    return NextResponse.json({ error: "This start time has already passed. Choose a later time." }, { status: 400 });
  }
  if (body.startTime !== undefined) data.startTime = start;
  if (body.endTime !== undefined) data.endTime = end;

  if (Object.keys(data).length === 0) {
    return NextResponse.json({ error: "Nothing to update." }, { status: 400 });
  }

  const updated = await prisma.event.update({
    where: { id: event.id },
    data,
    include: { attendees: true, client: true, project: true },
  });

  const { queued } = await notifyEventAttendees(event.id, session.accountId, "UPDATED");
  return NextResponse.json({ success: true, event: updated, notified: queued });
}

// DELETE /api/events/:id -> attendees receive a cancellation (.ics METHOD:CANCEL) before the event is removed
export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const loaded = await loadEditableEvent(request, params);
  if ("error" in loaded) return loaded.error;
  const { session, event } = loaded;

  let notified = 0;
  if (event.endTime > new Date()) {
    try {
      notified = (await notifyEventAttendees(event.id, session.accountId, "CANCELLED")).queued;
    } catch (err: any) {
      console.error("[Event cancel notification error]:", err?.message);
    }
  }

  await prisma.event.delete({
    where: { id: event.id },
  });

  return NextResponse.json({ success: true, message: "Event removed", notified });
}
