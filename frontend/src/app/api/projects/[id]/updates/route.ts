import { NextResponse } from "next/server";
import { requireSession } from "@/lib/api";
import { requireProjectAccess } from "@/lib/auth/access";
import { prisma } from "@/lib/prisma";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await requireSession(request);
  if (session instanceof NextResponse) return session;

  const { id } = await params;

  const project = await prisma.project.findFirst({
    where: { id, accountId: session.accountId },
    include: { client: true },
  });

  if (!project || (session.role === "EMPLOYEE" && !project.isActive)) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  try {
    await requireProjectAccess(session, project);
  } catch {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  const body = await request.json();
  const { title, body: updateBody, notifyClient } = body;

  if (!title || !updateBody) {
    return NextResponse.json(
      { error: "Title and update body are required" },
      { status: 400 }
    );
  }

  const statusUpdate = await prisma.statusUpdate.create({
    data: {
      accountId: session.accountId,
      projectId: project.id,
      userId: session.userId,
      title,
      body: updateBody,
      notifyClient: Boolean(notifyClient),
    },
    include: {
      user: { select: { id: true, name: true } },
    },
  });

  // If notifyClient is checked, enqueue notification
  if (notifyClient && project.client.email) {
    await prisma.notification.create({
      data: {
        accountId: session.accountId,
        type: "STATUS_UPDATE",
        recipientEmail: project.client.email,
        subject: `Project Update: ${project.name} - ${title}`,
        status: "QUEUED",
      },
    });
  }

  return NextResponse.json({ statusUpdate });
}
