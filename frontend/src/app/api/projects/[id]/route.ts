import { NextResponse } from "next/server";
import { errorResponse, requireSession } from "@/lib/api";
import { requireClientAccess, requireProjectAccess } from "@/lib/auth/access";
import { prisma } from "@/lib/prisma";
import { getSubProjectsByProject } from "@/services/subProjectService";
import { setProjectTeam } from "@/services/clientAssignments";
import { notifyNewClientAssignments } from "@/services/assignmentNotifications";
import { cleanStage, cleanText, cleanWebUrl, readJson } from "@/lib/validation";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await requireSession(request);
  if (session instanceof NextResponse) return session;

  const { id } = await params;

  const project = await prisma.project.findFirst({
    where: { id, accountId: session.accountId },
    include: {
      client: {
        select: { id: true, name: true, company: true, email: session.role === "ADMIN" },
      },
      statusUpdates: {
        orderBy: { createdAt: "desc" },
        include: { user: { select: { id: true, name: true } } },
      },
      timeEntries: {
        orderBy: { startedAt: "desc" },
        take: 10,
        include: { user: { select: { id: true, name: true } } },
      },
    },
  });

  // An inactive project is hidden from employees
  if (!project || (session.role === "EMPLOYEE" && !project.isActive)) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  try {
    await requireProjectAccess(session, project);
  } catch (error: any) {
    return errorResponse(error, { notFound: "Project not found" });
  }

  const subProjects = await getSubProjectsByProject(project.id);
  return NextResponse.json({ project: { ...project, subProjects } });
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await requireSession(request, { admin: true });
  if (session instanceof NextResponse) return session;

  const { id } = await params;

  const existingProject = await prisma.project.findFirst({
    where: { id, accountId: session.accountId },
  });

  if (!existingProject) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  try {
    const body = await readJson(request);
    const { clientId, isActive } = body;
    const name = body.name !== undefined ? cleanText(body.name, "Project name", { required: true }) : undefined;
    const description = body.description !== undefined ? cleanText(body.description, "Description", { max: 5000 }) : undefined;
    const stage = body.stage !== undefined ? cleanStage(body.stage) : undefined;
    const stagingUrl = body.stagingUrl !== undefined ? cleanWebUrl(body.stagingUrl, "Staging link") : undefined;
    const liveUrl = body.liveUrl !== undefined ? cleanWebUrl(body.liveUrl, "Live link") : undefined;

    const teamUserIds: string[] | null = Array.isArray(body.teamUserIds)
      ? body.teamUserIds.filter((u: unknown): u is string => typeof u === "string")
      : null;


    if (clientId && clientId !== existingProject.clientId) {
      await requireClientAccess(session, clientId);
    }

    const targetStage = stage || existingProject.stage;
    const effectiveStagingUrl =
      stagingUrl !== undefined ? stagingUrl : existingProject.stagingUrl;

    // Invariant: Staging URL is required before Awaiting review
    if (targetStage === "AWAITING_REVIEW" && (!effectiveStagingUrl || !effectiveStagingUrl.trim())) {
      return NextResponse.json(
        { error: "A staging URL is required before a project can enter Awaiting review." },
        { status: 400 }
      );
    }

    const updated = await prisma.project.update({
      where: { id },
      data: {
        clientId: clientId || undefined,
        // Moved to another client: the old client's employees no longer have it by name
        assignments: clientId && clientId !== existingProject.clientId ? { set: [] } : undefined,
        name: name ?? undefined,
        description,
        stage: stage ?? undefined,
        stagingUrl,
        liveUrl,
        isActive: typeof isActive === "boolean" ? isActive : undefined,
      },
      include: {
        client: {
          select: { id: true, name: true, company: true, email: true },
        },
      },
    });

    await prisma.auditLog.create({
      data: {
        accountId: session.accountId,
        userId: session.userId,
        action: "UPDATE",
        entityType: "PROJECT",
        entityId: updated.id,
        details: JSON.stringify({ name: updated.name, stage: updated.stage, isActive: updated.isActive }),
      },
    });

    // Team chosen in the project form
    if (teamUserIds) {
      const team = await setProjectTeam(prisma, {
        accountId: session.accountId,
        clientId: updated.clientId,
        projectId: updated.id,
        userIds: teamUserIds,
      });
      if (team.added.length > 0) {
        notifyNewClientAssignments({
          accountId: session.accountId,
          before: team.before,
          after: team.added,
          assignedByUserId: session.userId,
        }).catch((err: any) => console.warn("[Assignment notification error]:", err?.message));
      }
    }


    return NextResponse.json({ project: updated });
  } catch (error: any) {
    return errorResponse(error, { notFound: "Client not found", fallback: "Failed to update project", label: "Update project error" });
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await requireSession(request, { admin: true });
  if (session instanceof NextResponse) return session;

  const { id } = await params;

  try {
    const existingProject = await prisma.project.findFirst({
      where: { id, accountId: session.accountId },
      select: { id: true, name: true, clientId: true },
    });

    if (!existingProject) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 });
    }

    await prisma.$transaction(async (tx: any) => {
      // Unlink optional project relations that do not have cascade configured
      await tx.event.updateMany({
        where: { projectId: id },
        data: { projectId: null },
      });

      await tx.invoice.updateMany({
        where: { projectId: id },
        data: { projectId: null },
      });

      await tx.message.updateMany({
        where: { projectId: id },
        data: { projectId: null },
      });

      await tx.proposal.updateMany({
        where: { projectId: id },
        data: { projectId: null },
      });

      // StatusUpdates and TimeEntries cascade automatically with Project
      await tx.project.delete({
        where: { id },
      });

      await tx.auditLog.create({
        data: {
          accountId: session.accountId,
          userId: session.userId,
          action: "DELETE",
          entityType: "PROJECT",
          entityId: id,
          details: JSON.stringify({ name: existingProject.name }),
        },
      });
    });


    return NextResponse.json({
      success: true,
      message: "Project deleted successfully",
    });
  } catch (error: any) {
    console.error("Delete project error:", error);
    return NextResponse.json({ error: "Failed to delete project" }, { status: 500 });
  }
}
