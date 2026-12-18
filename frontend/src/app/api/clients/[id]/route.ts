import { NextResponse } from "next/server";
import { errorResponse, requireSession } from "@/lib/api";
import { requireClientAccess } from "@/lib/auth/access";
import { prisma } from "@/lib/prisma";
import { notifyNewClientAssignments } from "@/services/assignmentNotifications";
import { readProjectAccess, saveAssignment } from "@/services/clientAssignments";
import { GENERAL_TEAM_COMPANY } from "@/constants";
import { cleanEmail, cleanPhone, cleanText, InputError, readJson } from "@/lib/validation";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await requireSession(request);
  if (session instanceof NextResponse) return session;

  // Client details are for Admins only
  if (session.role !== "ADMIN") {
    return NextResponse.json({ error: "Client not found" }, { status: 404 });
  }

  const { id } = await params;

  try {
    const client = await requireClientAccess(session, id);
    const fullClient = await prisma.client.findUnique({
      where: { id: client.id },
      include: {
        assignments: {
          include: {
            user: { select: { id: true, name: true, email: true, role: true } },
          },
        },
        projects: {
          orderBy: { createdAt: "desc" },
          include: {
            statusUpdates: { orderBy: { createdAt: "desc" }, take: 5 },
            timeEntries: { orderBy: { startedAt: "desc" }, take: 10 },
          },
        },
      },
    });

    let chatLink = (fullClient as any)?.chatLink || null;
    if (!chatLink && fullClient?.notes) {
      const match = fullClient.notes.match(/(?:\[Chat Link\]|Chat Link|chatLink):\s*(https?:\/\/\S+|\S+)/i);
      if (match) chatLink = match[1].trim();
    }


    return NextResponse.json({
      client: {
        ...fullClient,
        chatLink,
      },
    });
  } catch (error: any) {
    return errorResponse(error, { notFound: "Client not found" });
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await requireSession(request, { admin: true });
  if (session instanceof NextResponse) return session;

  const { id } = await params;

  try {
    await requireClientAccess(session, id);
    const body = await readJson(request);
    const { chatLink, assignedUserIds, isActive } = body;
    // Only the fields that were sent are checked and changed
    const name = body.name !== undefined ? cleanText(body.name, "Client name", { required: true }) : undefined;
    const email = body.email !== undefined ? cleanEmail(body.email, "Client email") : undefined;
    const company = body.company !== undefined ? cleanText(body.company, "Company") : undefined;
    const phone = body.phone !== undefined ? cleanPhone(body.phone) : undefined;
    const notes = body.notes !== undefined ? cleanText(body.notes, "Notes", { max: 5000 }) : undefined;
    if (email) {
      const duplicate = await prisma.client.findFirst({
        where: { accountId: session.accountId, id: { not: id }, email: { equals: email, mode: "insensitive" } },
        select: { id: true },
      });
      if (duplicate) throw new InputError("Another client already uses this email.", 409);
    }

    let updatedNotes = notes !== undefined ? (notes?.trim() || "") : undefined;
    if (chatLink !== undefined) {
      if (updatedNotes !== undefined) {
        updatedNotes = updatedNotes.replace(/(?:\r?\n)?\[Chat Link\]:.*$/im, "").trim();
        if (chatLink?.trim()) {
          const linkTag = `[Chat Link]: ${chatLink.trim()}`;
          updatedNotes = updatedNotes ? `${updatedNotes}\n${linkTag}` : linkTag;
        }
      }
    }

    // Only users of this account can be assigned
    let validAssignedUserIds: string[] | null = null;
    let assignmentsBefore = new Set<string>();
    if (Array.isArray(assignedUserIds)) {
      const requested = assignedUserIds.filter((u: unknown): u is string => typeof u === "string");
      const valid = await prisma.user.findMany({
        where: { accountId: session.accountId, id: { in: requested } },
        select: { id: true },
      });
      validAssignedUserIds = valid.map((u: any) => u.id);
      const previous = await prisma.clientAssignment.findMany({
        where: { clientId: id, accountId: session.accountId },
        select: { clientId: true, userId: true },
      });
      assignmentsBefore = new Set(previous.map((p: any) => `${p.clientId}:${p.userId}`));
    }

    const updated = await prisma.$transaction(async (tx: any) => {
      // If assignedUserIds is provided, sync team assignments
      if (validAssignedUserIds) {
        await tx.clientAssignment.deleteMany({
          where: { clientId: id, userId: { notIn: validAssignedUserIds } },
        });
        for (const userId of validAssignedUserIds) {
          await saveAssignment(tx, {
            accountId: session.accountId,
            clientId: id,
            userId,
            access: readProjectAccess(body, userId),
          });
        }
      }

      const client = await tx.client.update({
        where: { id },
        data: {
          name: name ?? undefined,
          company: company !== undefined ? company : undefined,
          email: email ?? undefined,
          phone: phone !== undefined ? phone : undefined,
          notes: updatedNotes !== undefined ? updatedNotes || null : undefined,
          isActive: typeof isActive === "boolean" ? isActive : undefined,
        },
        include: {
          assignments: {
            include: {
              user: { select: { id: true, name: true, email: true, role: true } },
            },
          },
          projects: {
            select: { id: true, name: true, stage: true },
          },
        },
      });

      await tx.auditLog.create({
        data: {
          accountId: session.accountId,
          userId: session.userId,
          action: "UPDATE",
          entityType: "CLIENT",
          entityId: id,
          details: JSON.stringify({ name: client.name, email: client.email, isActive: client.isActive }),
        },
      });

      return client;
    });

    if (validAssignedUserIds) {
      try {
        await notifyNewClientAssignments({
          accountId: session.accountId,
          before: assignmentsBefore,
          after: validAssignedUserIds.map((userId) => ({ clientId: id, userId })),
          assignedByUserId: session.userId,
        });
      } catch (err: any) {
        console.warn("[Assignment notification error]:", err?.message);
      }
    }

    if (chatLink !== undefined) {
      try {
        await prisma.$executeRawUnsafe(
          'UPDATE ch_clients SET "chatLink" = $1 WHERE id = $2',
          chatLink?.trim() || null,
          id
        );
      } catch {}
    }


    return NextResponse.json({
      client: {
        ...updated,
        chatLink: chatLink !== undefined ? (chatLink?.trim() || null) : ((updated as any).chatLink || null),
      },
    });
  } catch (error: any) {
    return errorResponse(error, { notFound: "Client not found", fallback: "Failed to update client", label: "Update client error" });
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
    const existingClient = await prisma.client.findFirst({
      where: { id, accountId: session.accountId },
      select: { id: true, name: true, email: true, company: true },
    });

    if (!existingClient || existingClient.company === GENERAL_TEAM_COMPANY) {
      return NextResponse.json({ error: "Client not found" }, { status: 404 });
    }

    await prisma.$transaction(async (tx: any) => {
      // Find all project IDs belonging to this client
      const clientProjects = await tx.project.findMany({
        where: { clientId: id },
        select: { id: true },
      });
      const projectIds = clientProjects.map((p: any) => p.id);

      // Stop running timers for this client or its projects
      await tx.timeEntry.updateMany({
        where: {
          OR: [
            { clientId: id },
            ...(projectIds.length > 0 ? [{ projectId: { in: projectIds } }] : []),
          ],
          isRunning: true,
        },
        data: {
          isRunning: false,
          stoppedAt: new Date(),
        },
      });

      // Remove the projects' tasks (a failed raw statement here would abort the whole transaction)
      if (projectIds.length > 0) {
        await tx.subProject.deleteMany({ where: { projectId: { in: projectIds } } });

        // Unlink project relations that don't cascade on delete
        await tx.event.updateMany({
          where: { projectId: { in: projectIds } },
          data: { projectId: null },
        });

        await tx.invoice.updateMany({
          where: { projectId: { in: projectIds } },
          data: { projectId: null },
        });

        await tx.message.updateMany({
          where: { projectId: { in: projectIds } },
          data: { projectId: null },
        });

        await tx.proposal.updateMany({
          where: { projectId: { in: projectIds } },
          data: { projectId: null },
        });
      }

      // 1. Clean up time entries linked by clientId or by any of this client's projects
      await tx.timeEntry.deleteMany({
        where: {
          OR: [
            { clientId: id },
            ...(projectIds.length > 0 ? [{ projectId: { in: projectIds } }] : []),
          ],
        },
      });

      // Clean up events linked directly to clientId or its projects
      await tx.event.deleteMany({
        where: {
          OR: [
            { clientId: id },
            ...(projectIds.length > 0 ? [{ projectId: { in: projectIds } }] : []),
          ],
        },
      });

      // 2. Delete the client (cascades to assignments, projects, status updates, invoices, messages, proposals)
      await tx.client.delete({
        where: { id },
      });

      // 3. Write audit log
      await tx.auditLog.create({
        data: {
          accountId: session.accountId,
          userId: session.userId,
          action: "DELETE",
          entityType: "CLIENT",
          entityId: id,
          details: JSON.stringify({ name: existingClient.name, email: existingClient.email }),
        },
      });
    });


    return NextResponse.json({
      success: true,
      message: "Client deleted successfully",
    });
  } catch (error: any) {
    console.error("Delete client error:", error);
    return NextResponse.json({ error: "Failed to delete client" }, { status: 500 });
  }
}
