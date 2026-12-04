import { prisma } from "@/lib/prisma";

/**
 * Make sure the client (and optional project / time entries) used to build a record belong to the
 * caller's account. Without this, a user of another account could attach a proposal or invoice to
 * someone else's client by id and read that client's details through it.
 * Throws an Error whose message starts with "Client not found" / "Project not found" / "Time entry not found".
 */
export async function assertOwnedRecords(params: {
  accountId: string;
  clientId: string;
  projectId?: string | null;
  timeEntryIds?: string[];
}) {
  const client = await prisma.client.findFirst({
    where: { id: params.clientId, accountId: params.accountId },
    select: { id: true },
  });
  if (!client) throw new Error("Client not found");

  if (params.projectId) {
    const project = await prisma.project.findFirst({
      where: { id: params.projectId, accountId: params.accountId, clientId: params.clientId },
      select: { id: true },
    });
    if (!project) throw new Error("Project not found for this client");
  }

  const entryIds = (params.timeEntryIds || []).filter(Boolean);
  if (entryIds.length > 0) {
    const count = await prisma.timeEntry.count({ where: { id: { in: entryIds }, accountId: params.accountId } });
    if (count !== new Set(entryIds).size) throw new Error("Time entry not found");
  }
}
