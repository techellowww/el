import { prisma } from "../prisma";
import { hashToken, SessionPayload } from "./token";
import { EXCLUDE_GENERAL_TEAM, GENERAL_TEAM_COMPANY } from "@/constants";

export class NotFoundError extends Error {
  statusCode: number = 404;
  constructor(message = "Resource not found") {
    super(message);
    this.name = "NotFoundError";
  }
}

export class ForbiddenError extends Error {
  statusCode: number = 403;
  constructor(message = "Forbidden") {
    super(message);
    this.name = "ForbiddenError";
  }
}

/**
 * Section 3 Rule:
 * Check client assignment in ONE shared place, so no page forgets it.
 * If an Employee asks for a client that is not theirs, return 404.
 * Never reveal that an unauthorized client exists.
 */
export async function requireClientAccess(user: SessionPayload, clientId: string) {
  // 1. Fetch client ensuring account scoping
  const client = await prisma.client.findFirst({
    where: {
      id: clientId,
      accountId: user.accountId,
    },
    include: {
      account: {
        select: { id: true, name: true, currency: true, logoUrl: true },
      },
    },
  });

  if (!client || client.company === GENERAL_TEAM_COMPANY) {
    throw new NotFoundError("Client not found");
  }

  // 2. If employee, verify client assignment (an inactive client is hidden from employees)
  if (user.role === "EMPLOYEE") {
    if (!client.isActive) throw new NotFoundError("Client not found");
    const assignment = await prisma.clientAssignment.findUnique({
      where: {
        clientId_userId: {
          clientId: client.id,
          userId: user.userId,
        },
      },
    });

    if (!assignment) {
      // Must return 404, never 403, to prevent client ID enumeration
      throw new NotFoundError("Client not found");
    }
  }

  return client;
}

/**
 * Projects an employee may see: all projects of an assigned client, or only the ones picked for them.
 * The chat server has its own copy (backend/src/lib/projectAccess.ts); keep the two in step.
 */
export function employeeProjectWhere(userId: string) {
  return {
    OR: [
      { client: { assignments: { some: { userId, allProjects: true } } } },
      { assignments: { some: { userId } } },
    ],
  };
}

/** Client access plus, for an employee, access to this project. Throws the same 404 for both. */
export async function requireProjectAccess(user: SessionPayload, project: { id: string; clientId: string }) {
  const client = await requireClientAccess(user, project.clientId);
  if (user.role === "EMPLOYEE") {
    const allowed = await prisma.project.count({ where: { id: project.id, ...employeeProjectWhere(user.userId) } });
    if (!allowed) throw new NotFoundError("Project not found");
  }
  return client;
}

/**
 * Section 3 Rule:
 * Employees have NO access to proposals, invoices or settings.
 */
export function requireAdmin(user: SessionPayload) {
  if (user.role !== "ADMIN") {
    throw new ForbiddenError("Admin access required");
  }
}

/**
 * Section 6 Rule:
 * Client links use a long random token. Store only a hash of it.
 * Refuse wrong, expired or guessed links with 404.
 */
export async function getClientByPortalToken(rawToken: string) {
  if (!rawToken || typeof rawToken !== "string") {
    throw new NotFoundError("Invalid or missing portal token");
  }

  const tokenHash = hashToken(rawToken);

  const client = await prisma.client.findFirst({
    where: {
      portalTokenHash: tokenHash,
    },
    include: {
      account: {
        select: {
          id: true,
          name: true,
          currency: true,
          logoUrl: true,
        },
      },
      projects: {
        where: { isActive: true },
        orderBy: { createdAt: "desc" },
        include: {
          statusUpdates: {
            orderBy: { createdAt: "desc" },
          },
        },
      },
    },
  });

  if (!client || !client.isActive) {
    throw new NotFoundError("Invalid or expired portal link");
  }

  if (client.portalTokenExpiresAt && client.portalTokenExpiresAt < new Date()) {
    throw new NotFoundError("Portal link has expired");
  }

  return client;
}

/**
 * Get all clients accessible to the current user in their account.
 * Only active clients, unless an Admin asks for the inactive ones too (the Clients page).
 */
export async function getAccessibleClients(user: SessionPayload, includeInactive = false) {
  if (user.role === "ADMIN") {
    return prisma.client.findMany({
      where: {
        accountId: user.accountId,
        // A client without a company (NULL) is a normal client; only the hidden General team record is excluded
        ...EXCLUDE_GENERAL_TEAM,
        ...(includeInactive ? {} : { isActive: true }),
      },
      orderBy: { name: "asc" },
      include: {
        assignments: {
          include: {
            user: { select: { id: true, name: true, email: true, role: true } },
            projects: { select: { id: true } },
          },
        },
        projects: {
          where: { isActive: true },
          select: { id: true, name: true, stage: true },
        },
      },
    });
  }

  // Employee: names of the assigned clients for dropdowns. Contact details and notes are on the
  // Clients page, which is for Admins only.
  return prisma.client.findMany({
    where: {
      accountId: user.accountId,
      // A client without a company (NULL) is a normal client; only the hidden General team record is excluded
        ...EXCLUDE_GENERAL_TEAM,
      isActive: true,
      assignments: {
        some: {
          userId: user.userId,
        },
      },
    },
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      company: true,
      isActive: true,
      createdAt: true,
      projects: {
        where: { isActive: true, ...employeeProjectWhere(user.userId) },
        select: { id: true, name: true, stage: true },
      },
    },
  });
}

/** Admins always; employees only when an admin ticked "Can create meetings" for them. Read fresh so a change applies at once. */
export async function userCanManageCalendar(session: { userId: string; role: string }): Promise<boolean> {
  if (session.role === "ADMIN") return true;
  const user = await prisma.user.findUnique({ where: { id: session.userId }, select: { canManageCalendar: true } });
  return Boolean(user?.canManageCalendar);
}
