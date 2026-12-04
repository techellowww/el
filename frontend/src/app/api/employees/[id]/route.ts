import { NextResponse } from "next/server";
import { requireSession } from "@/lib/api";
import { invalidateSessionCache } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import bcrypt from "bcryptjs";
import { computeActiveSeconds } from "@/services/timerEngine";
import { notifyNewClientAssignments } from "@/services/assignmentNotifications";

// PATCH /api/employees/[id]
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await requireSession(request, { admin: true });
  if (session instanceof NextResponse) return session;

  const { id } = await params;
  const targetUser = await prisma.user.findFirst({
    where: { id, accountId: session.accountId },
  });

  if (!targetUser) {
    return NextResponse.json({ error: "Employee not found" }, { status: 404 });
  }

  const body = await request.json();
  const { name, role, isActive, password, assignedClientIds } = body;

  if (role !== undefined && role !== "ADMIN" && role !== "EMPLOYEE") {
    return NextResponse.json({ error: "Role must be ADMIN or EMPLOYEE" }, { status: 400 });
  }
  // The account must always keep at least one active Admin: refuse demoting or deactivating the last one
  const losesAdmin =
    targetUser.role === "ADMIN" &&
    targetUser.isActive &&
    ((role !== undefined && role !== "ADMIN") || isActive === false);
  if (losesAdmin) {
    const otherActiveAdmins = await prisma.user.count({
      where: { accountId: session.accountId, role: "ADMIN", isActive: true, id: { not: id } },
    });
    if (otherActiveAdmins === 0) {
      return NextResponse.json(
        { error: "This is the only active Admin. Make another person Admin first." },
        { status: 409 }
      );
    }
  }
  if (id === session.userId && isActive === false) {
    return NextResponse.json({ error: "You cannot deactivate your own account." }, { status: 409 });
  }

  let passwordHash: string | undefined = undefined;
  if (password && typeof password === "string" && password.trim().length > 0) {
    const salt = await bcrypt.genSalt(10);
    passwordHash = await bcrypt.hash(password.trim(), salt);
  }

  // If employee is being deactivated, stop any running timer they currently have
  if (isActive === false) {
    // Finalize the running timer with its tracked duration (pause-aware), as a normal stop would
    const running = await prisma.timeEntry.findMany({
      where: { accountId: session.accountId, userId: id, isRunning: true },
    });
    for (const entry of running) {
      const stoppedAt = (entry as any).pausedAt ? new Date((entry as any).pausedAt) : new Date();
      await prisma.timeEntry.updateMany({
        where: { id: entry.id, isRunning: true },
        data: {
          isRunning: false,
          stoppedAt,
          pausedAt: null,
          durationSeconds: computeActiveSeconds(entry as any, stoppedAt),
        } as any,
      });
    }
  }

  // Update user
  const updatedUser = await prisma.user.update({
    where: { id },
    data: {
      name: name ?? undefined,
      role: role ?? undefined,
      isActive: isActive !== undefined ? isActive : undefined,
      passwordHash: passwordHash ?? undefined,
    },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      isActive: true,
      updatedAt: true,
    },
  });

  // Role or active-status changes apply on the next request, not after the session cache expires
  invalidateSessionCache(id);

  // If assignedClientIds is provided, sync client assignments
  if (Array.isArray(assignedClientIds)) {
    // Only clients of this account can be assigned
    const requestedClientIds = assignedClientIds.filter((c: unknown): c is string => typeof c === "string");
    const validClients = await prisma.client.findMany({
      where: { accountId: session.accountId, id: { in: requestedClientIds } },
      select: { id: true },
    });
    const validClientIds = validClients.map((c: any) => c.id);
    const previous = await prisma.clientAssignment.findMany({
      where: { accountId: session.accountId, userId: id },
      select: { clientId: true, userId: true },
    });
    const assignmentsBefore = new Set<string>(previous.map((p: any) => `${p.clientId}:${p.userId}`));

    // Delete existing assignments
    await prisma.clientAssignment.deleteMany({
      where: {
        accountId: session.accountId,
        userId: id,
      },
    });

    // Create new assignments
    if (validClientIds.length > 0) {
      await prisma.clientAssignment.createMany({
        data: validClientIds.map((clientId: string) => ({
          accountId: session.accountId,
          clientId,
          userId: id,
        })),
        skipDuplicates: true,
      });
    }

    try {
      await notifyNewClientAssignments({
        accountId: session.accountId,
        before: assignmentsBefore,
        after: validClientIds.map((clientId: string) => ({ clientId, userId: id })),
        assignedByUserId: session.userId,
      });
    } catch (err: any) {
      console.warn("[Assignment notification error]:", err?.message);
    }
  }

  await prisma.auditLog.create({
    data: {
      accountId: session.accountId,
      userId: session.userId,
      action: "UPDATE",
      entityType: "EMPLOYEE",
      entityId: id,
      details: JSON.stringify({ name, role, isActive }),
    },
  });

  return NextResponse.json({ employee: updatedUser });
}

// DELETE /api/employees/[id]
export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await requireSession(request, { admin: true });
  if (session instanceof NextResponse) return session;

  const { id } = await params;

  if (id === session.userId) {
    return NextResponse.json(
      { error: "You cannot delete your own admin account." },
      { status: 400 }
    );
  }

  const targetUser = await prisma.user.findFirst({
    where: { id, accountId: session.accountId },
  });

  if (!targetUser) {
    return NextResponse.json({ error: "Employee not found" }, { status: 404 });
  }

  await prisma.user.delete({
    where: { id },
  });

  await prisma.auditLog.create({
    data: {
      accountId: session.accountId,
      userId: session.userId,
      action: "DELETE",
      entityType: "EMPLOYEE",
      entityId: id,
      details: JSON.stringify({ email: targetUser.email, name: targetUser.name }),
    },
  });

  return NextResponse.json({ success: true, message: "Employee removed successfully" });
}
