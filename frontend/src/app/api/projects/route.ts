import { NextResponse } from "next/server";
import { errorResponse, requireSession } from "@/lib/api";
import { employeeProjectWhere, requireClientAccess } from "@/lib/auth/access";
import { assignmentCovers, setProjectTeam } from "@/services/clientAssignments";
import { notifyNewClientAssignments } from "@/services/assignmentNotifications";
import { prisma } from "@/lib/prisma";
import { cleanStage, cleanText, cleanWebUrl, readJson } from "@/lib/validation";

// GET /api/projects
// Active projects of active clients. ?include=inactive (Admin, Projects page) adds the inactive ones.
export async function GET(request?: Request) {
  const session = await requireSession(request);
  if (session instanceof NextResponse) return session;

  const whereClause: any = {
    accountId: session.accountId,
  };

  const includeInactive =
    session.role === "ADMIN" && Boolean(request) && new URL(request!.url).searchParams.get("include") === "inactive";
  if (!includeInactive) {
    whereClause.isActive = true;
    whereClause.client = { isActive: true };
  }

  // Employees only see the projects they were given
  const isEmployee = session.role === "EMPLOYEE";
  if (isEmployee) Object.assign(whereClause, employeeProjectWhere(session.userId));

  const [projects, allSubProjects, trackedTime] = await Promise.all([
    prisma.project.findMany({
      where: whereClause,
      orderBy: { createdAt: "desc" },
      include: {
        client: {
          select: {
            id: true,
            name: true,
            company: true,
            // Contact details and notes are for Admins only
            email: !isEmployee,
            notes: !isEmployee,
            isActive: true,
            assignments: {
              select: {
                userId: true,
                allProjects: true,
                projects: { select: { id: true } },
                user: { select: { id: true, name: true, email: true, role: true } },
              },
            },
          },
        },
        statusUpdates: {
          orderBy: { createdAt: "desc" },
          take: 3,
          include: {
            user: { select: { id: true, name: true } },
          },
        },
        _count: {
          select: { timeEntries: true },
        },
      },
    }),
    prisma.subProject
      .findMany({
        where: { accountId: session.accountId },
        orderBy: { createdAt: "desc" },
      })
      .catch(() => []),
    // Finished time per project and task. Employees see their own time only, same as the Time Sheet.
    prisma.timeEntry.groupBy({
      by: ["projectId", "subProjectId"],
      where: {
        accountId: session.accountId,
        isRunning: false,
        ...(session.role === "ADMIN" ? {} : { userId: session.userId }),
      },
      _sum: { durationSeconds: true },
    }),
  ]);
  const secondsFor = (projectId: string, subProjectId: string | null): number =>
    trackedTime.find((t: any) => t.projectId === projectId && t.subProjectId === subProjectId)?._sum.durationSeconds || 0;

  const subProjectsMap: Record<string, any[]> = {};
  for (const sp of allSubProjects) {
    if (!subProjectsMap[sp.projectId]) subProjectsMap[sp.projectId] = [];
    subProjectsMap[sp.projectId].push({
      id: sp.id,
      projectId: sp.projectId,
      accountId: sp.accountId,
      name: sp.name,
      description: sp.description,
      stage: sp.stage,
      trackedSeconds: secondsFor(sp.projectId, sp.id),
      budgetHours: sp.budgetHours !== null ? Number(sp.budgetHours) : null,
      createdAt: sp.createdAt instanceof Date ? sp.createdAt.toISOString() : String(sp.createdAt),
      updatedAt: sp.updatedAt instanceof Date ? sp.updatedAt.toISOString() : String(sp.updatedAt),
    });
  }

  const projectsWithSubProjects = projects.map((p: any) => ({
    ...p,
    // Only the people who work on this project
    client: {
      ...p.client,
      assignments: p.client.assignments
        .filter((a: any) => assignmentCovers(a, p.id))
        .map((a: any) => ({ userId: a.userId, user: a.user })),
    },
    subProjects: subProjectsMap[p.id] || [],
    generalSeconds: secondsFor(p.id, null),
    trackedSeconds: trackedTime
      .filter((t: any) => t.projectId === p.id)
      .reduce((sum: number, t: any) => sum + (t._sum.durationSeconds || 0), 0),
  }));

  const responseData = { projects: projectsWithSubProjects };
  return NextResponse.json(responseData);
}

// POST /api/projects (Admin only)
export async function POST(request: Request) {
  const session = await requireSession(request, { admin: true });
  if (session instanceof NextResponse) return session;

  try {
    const body = await readJson(request);
    const { clientId } = body;
    const name = cleanText(body.name, "Project name", { required: true })!;
    const description = cleanText(body.description, "Description", { max: 5000 });
    const stage = cleanStage(body.stage);
    const stagingUrl = cleanWebUrl(body.stagingUrl, "Staging link");
    const liveUrl = cleanWebUrl(body.liveUrl, "Live link");

    const teamUserIds: string[] | null = Array.isArray(body.teamUserIds)
      ? body.teamUserIds.filter((u: unknown): u is string => typeof u === "string")
      : null;

    if (!clientId || !name) {
      return NextResponse.json(
        { error: "Client ID and project name are required" },
        { status: 400 }
      );
    }

    // Verify client belongs to account
    await requireClientAccess(session, clientId);

    const projectStage = stage || "DISCOVERY";

    // Section 5 Module 3 Invariant: Staging URL required before Awaiting review
    if (projectStage === "AWAITING_REVIEW" && (!stagingUrl || !stagingUrl.trim())) {
      return NextResponse.json(
        { error: "A staging URL is required before a project can enter Awaiting review." },
        { status: 400 }
      );
    }

    const project = await prisma.project.create({
      data: {
        accountId: session.accountId,
        clientId,
        name,
        description,
        stage: projectStage,
        stagingUrl,
        liveUrl,
      },
      include: {
        client: {
          select: { id: true, name: true, company: true },
        },
      },
    });

    await prisma.auditLog.create({
      data: {
        accountId: session.accountId,
        userId: session.userId,
        action: "CREATE",
        entityType: "PROJECT",
        entityId: project.id,
        details: JSON.stringify({ name: project.name, stage: project.stage }),
      },
    });

    // Team chosen in the project form
    if (teamUserIds) {
      const team = await setProjectTeam(prisma, {
        accountId: session.accountId,
        clientId: project.clientId,
        projectId: project.id,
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


    return NextResponse.json({ project }, { status: 201 });
  } catch (error: any) {
    return errorResponse(error, { notFound: "Client not found", fallback: "Failed to create project", label: "Create project error" });
  }
}
