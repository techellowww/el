import { prisma } from "@/lib/prisma";
import { queueNotification } from "./notificationService";

/**
 * Email each staff member who was newly assigned to a client (Section 8: "email staff when they are assigned").
 * `before` is the set of "clientId:userId" pairs that existed before the change.
 */
export async function notifyNewClientAssignments(params: {
  accountId: string;
  before: Set<string>;
  after: Array<{ clientId: string; userId: string }>;
  assignedByUserId?: string;
}) {
  const added = params.after.filter((p) => !params.before.has(`${p.clientId}:${p.userId}`));
  if (added.length === 0) return { queued: 0 };

  const [users, clients, assigner] = await Promise.all([
    prisma.user.findMany({
      where: { accountId: params.accountId, id: { in: added.map((a) => a.userId) }, isActive: true },
      select: { id: true, name: true, email: true },
    }),
    prisma.client.findMany({
      where: { accountId: params.accountId, id: { in: added.map((a) => a.clientId) } },
      select: { id: true, name: true, company: true },
    }),
    params.assignedByUserId
      ? prisma.user.findUnique({ where: { id: params.assignedByUserId }, select: { name: true } })
      : Promise.resolve(null),
  ]);
  const userById = new Map(users.map((u: any) => [u.id, u]));
  const clientById = new Map(clients.map((c: any) => [c.id, c]));
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";

  let queued = 0;
  for (const pair of added) {
    const user: any = userById.get(pair.userId);
    const client: any = clientById.get(pair.clientId);
    if (!user?.email || !client) continue;
    if (params.assignedByUserId && user.id === params.assignedByUserId) continue;
    const clientLabel = client.company ? `${client.name} (${client.company})` : client.name;
    const record = await queueNotification({
      accountId: params.accountId,
      type: "CLIENT_ASSIGNED",
      recipientEmail: user.email,
      subject: `You have been assigned to ${client.name}`,
      metadata: {
        heading: `New client assignment: ${client.name}`,
        lines: [
          `Hello ${user.name || "there"},`,
          `${assigner?.name || "An administrator"} assigned you to the client ${clientLabel}.`,
          "You can now see this client's projects and take part in its chat channels.",
        ],
        buttonText: "Open Clients",
        buttonUrl: `${appUrl}/clients`,
      },
    });
    if (record) queued++;
  }
  return { queued };
}
