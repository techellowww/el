import { NextResponse } from "next/server";
import { requireSession } from "@/lib/api";
import { requireProjectAccess } from "@/lib/auth/access";
import { prisma } from "@/lib/prisma";
import { cleanText, errorStatus, readJson } from "@/lib/validation";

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

  let title: string, updateBody: string, notifyClient: unknown;
  try {
    const body = await readJson(request);
    title = cleanText(body.title, "Title", { required: true })!;
    updateBody = cleanText(body.body, "Update", { max: 10000, required: true })!;
    notifyClient = body.notifyClient;
  } catch (err: any) {
    const { status, error } = errorStatus(err, "Could not post the update.");
    return NextResponse.json({ error }, { status });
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
