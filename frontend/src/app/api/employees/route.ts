import { NextResponse } from "next/server";
import { requireSession } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import bcrypt from "bcryptjs";
import { EXCLUDE_GENERAL_TEAM } from "@/constants";
import { readProjectAccess, saveAssignment } from "@/services/clientAssignments";
import { cleanEmail, cleanPassword, cleanText, errorStatus, readJson } from "@/lib/validation";

export const dynamic = "force-dynamic";

// GET /api/employees
export async function GET(request?: Request) {
  const session = await requireSession(request);
  if (session instanceof NextResponse) return session;

  // Non-admin employees only receive minimal active teammate directory (for calendar attendee selection),
  // without emails, phones, assigned clients, tracked hours, or active timers.
  if (session.role !== "ADMIN") {
    try {
      const teammates = await prisma.user.findMany({
        where: { accountId: session.accountId, isActive: true },
        select: {
          id: true,
          name: true,
          displayName: true,
          role: true,
          avatarUrl: true,
          department: true,
          employeeId: true,
        },
        orderBy: { createdAt: "asc" },
      });
      return NextResponse.json({ employees: teammates, clients: [] });
    } catch {
      const teammates = await prisma.user.findMany({
        where: { accountId: session.accountId, isActive: true },
        select: {
          id: true,
          name: true,
          role: true,
        },
        orderBy: { createdAt: "asc" },
      });
      return NextResponse.json({ employees: teammates, clients: [] });
    }
  }

  let users: any[] = [];
  let clients: any[] = [];
  let timeAggregates: any[] = [];

  try {
    const res = await Promise.all([
      prisma.user.findMany({
        where: { accountId: session.accountId },
        select: {
          id: true,
          name: true,
          displayName: true,
          title: true,
          phone: true,
          avatarUrl: true,
          timezone: true,
          bio: true,
          department: true,
          employeeId: true,
          email: true,
          role: true,
          isActive: true,
          canManageCalendar: true,
          createdAt: true,
          assignedClients: {
            include: {
              client: { select: { id: true, name: true, company: true, isActive: true } },
              projects: { select: { id: true } },
            },
          },
          timeEntries: {
            where: { isRunning: true },
            select: {
              id: true,
              startedAt: true,
              description: true,
              project: { select: { id: true, name: true } },
            },
            take: 1,
          },
        },
        orderBy: { createdAt: "asc" },
      }),
      prisma.client.findMany({
        where: {
          accountId: session.accountId,
          // A client without a company (NULL) is a normal client; only the hidden General team record is excluded
        ...EXCLUDE_GENERAL_TEAM,
          isActive: true,
        },
        select: {
          id: true,
          name: true,
          company: true,
          projects: { where: { isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } },
        },
        orderBy: { name: "asc" },
      }),
      prisma.timeEntry.groupBy({
        by: ["userId"],
        where: { accountId: session.accountId, isRunning: false },
        _sum: { durationSeconds: true },
      }),
    ]);
    users = res[0];
    clients = res[1];
    timeAggregates = res[2];
  } catch (err: any) {
    if (err?.message?.includes('displayName') || err?.message?.includes('Unknown field') || err?.code === 'P2009') {
      const res = await Promise.all([
        prisma.user.findMany({
          where: { accountId: session.accountId },
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
            isActive: true,
            createdAt: true,
            assignedClients: {
              include: {
                client: { select: { id: true, name: true, company: true, isActive: true } },
                projects: { select: { id: true } },
              },
            },
            timeEntries: {
              where: { isRunning: true },
              select: {
                id: true,
                startedAt: true,
                description: true,
                project: { select: { id: true, name: true } },
              },
              take: 1,
            },
          },
          orderBy: { createdAt: "asc" },
        }),
        prisma.client.findMany({
          where: {
            accountId: session.accountId,
            // A client without a company (NULL) is a normal client; only the hidden General team record is excluded
        ...EXCLUDE_GENERAL_TEAM,
          isActive: true,
          },
          select: {
          id: true,
          name: true,
          company: true,
          projects: { where: { isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } },
        },
          orderBy: { name: "asc" },
        }),
        prisma.timeEntry.groupBy({
          by: ["userId"],
          where: { accountId: session.accountId, isRunning: false },
          _sum: { durationSeconds: true },
        }),
      ]);
      users = res[0];
      clients = res[1];
      timeAggregates = res[2];

      try {
        const rawUsers: any = await prisma.$queryRawUnsafe(
          `SELECT id, "displayName", "title", "phone", "avatarUrl", "timezone", "bio", "department", "employeeId" FROM clienthub.ch_users WHERE "accountId" = $1`,
          session.accountId
        );
        const rawMap = new Map((rawUsers || []).map((r: any) => [r.id, r]));
        for (const u of users) {
          const raw = rawMap.get(u.id);
          if (raw) Object.assign(u, raw);
        }
      } catch {}
    } else {
      throw err;
    }
  }

  const userTimeMap = new Map<string, number>();
  for (const agg of timeAggregates) {
    userTimeMap.set(agg.userId, agg._sum.durationSeconds || 0);
  }

  const employees = users.map((u: any) => ({
    id: u.id,
    name: u.name,
    displayName: u.displayName,
    title: u.title,
    phone: u.phone,
    avatarUrl: u.avatarUrl,
    timezone: u.timezone,
    bio: u.bio,
    department: u.department,
    employeeId: u.employeeId,
    email: u.email,
    role: u.role,
    isActive: u.isActive,
    canManageCalendar: u.role === "ADMIN" || Boolean(u.canManageCalendar),
    createdAt: u.createdAt,
    assignedClients: u.assignedClients
      .filter((a: any) => a.client.isActive)
      .map((a: any) => ({ ...a.client, allProjects: a.allProjects, projectIds: a.projects.map((p: any) => p.id) })),
    totalTrackedSeconds: userTimeMap.get(u.id) || 0,
    activeTimer: u.timeEntries.length > 0 ? u.timeEntries[0] : null,
  }));

  return NextResponse.json({ employees, clients });
}

// POST /api/employees
export async function POST(request: Request) {
  const session = await requireSession(request, { admin: true });
  if (session instanceof NextResponse) return session;

  let body: any, name: string, normalizedEmail: string, password: string;
  try {
    body = await readJson(request);
    name = cleanText(body.name, "Name", { max: 120, required: true })!;
    normalizedEmail = cleanEmail(body.email)!;
    password = cleanPassword(body.password);
    if (body.role !== undefined && body.role !== "ADMIN" && body.role !== "EMPLOYEE") {
      return NextResponse.json({ error: "Role must be ADMIN or EMPLOYEE" }, { status: 400 });
    }
  } catch (err: any) {
    const { status, error } = errorStatus(err, "Could not add the employee.");
    return NextResponse.json({ error }, { status });
  }
  const { role, assignedClientIds, canManageCalendar } = body;
  const existing = await prisma.user.findFirst({
    where: { accountId: session.accountId, email: normalizedEmail },
  });

  if (existing) {
    return NextResponse.json(
      { error: "A user with this email already exists in your agency." },
      { status: 400 }
    );
  }

  const salt = await bcrypt.genSalt(10);
  const passwordHash = await bcrypt.hash(password, salt);

  const newUser = await prisma.user.create({
    data: {
      accountId: session.accountId,
      name,
      email: normalizedEmail,
      passwordHash,
      role: role === "ADMIN" ? "ADMIN" : "EMPLOYEE",
      canManageCalendar: canManageCalendar === true,
    },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      isActive: true,
      canManageCalendar: true,
      createdAt: true,
    },
  });

  if (Array.isArray(assignedClientIds)) {
    // Only clients of this account can be assigned
    const validClients = await prisma.client.findMany({
      where: {
        accountId: session.accountId,
        id: { in: assignedClientIds.filter((c: unknown): c is string => typeof c === "string") },
      },
      select: { id: true },
    });
    for (const { id: clientId } of validClients) {
      await saveAssignment(prisma, {
        accountId: session.accountId,
        clientId,
        userId: newUser.id,
        access: readProjectAccess(body, clientId),
      });
    }
  }

  await prisma.auditLog.create({
    data: {
      accountId: session.accountId,
      userId: session.userId,
      action: "CREATE",
      entityType: "EMPLOYEE",
      entityId: newUser.id,
      details: JSON.stringify({ name, email: normalizedEmail, role, canManageCalendar: canManageCalendar === true }),
    },
  });

  return NextResponse.json({ employee: newUser });
}
