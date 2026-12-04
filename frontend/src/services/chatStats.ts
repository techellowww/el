import { Prisma } from "@/generated/prisma-client";
import { prisma } from "@/lib/prisma";
import { GENERAL_TEAM_COMPANY } from "@/constants";

export type ChannelStat = { total: number; unread: number; lastId: string | null };

/**
 * Message totals, unread counts and the newest message id for every chat channel a user can see,
 * in ONE query (instead of three queries per client and per project).
 *
 * Channel keys and rules (same as the previous per-channel queries):
 *  - General team chat (key = generalClientId): internal notes on the General client, no project.
 *  - Client chat (key = clientId): non-internal messages on the client, no project.
 *  - Project chat (key = projectId): every message tagged to the project.
 * Unread = not deleted, not sent by this user, and newer than the user's read mark for the channel's client
 * (a project chat uses its client's read mark).
 */
export async function getChannelStats(params: {
  accountId: string;
  userId: string;
  generalClientId: string;
  clientIds: string[];
  projectIds: string[];
}): Promise<Map<string, ChannelStat>> {
  const { accountId, userId, generalClientId, clientIds, projectIds } = params;
  const rows: Array<{ key: string; total: number; unread: number; lastId: string | null }> = await prisma.$queryRaw(Prisma.sql`
    WITH scoped AS (
      SELECT m.id, m."createdAt", m."senderUserId",
             COALESCE(m."projectId", m."clientId") AS key,
             COALESCE(p."clientId", m."clientId") AS read_client
      FROM ch_messages m
      LEFT JOIN ch_projects p ON p.id = m."projectId"
      WHERE m."accountId" = ${accountId}
        AND m."isDeleted" = false
        AND (
          (m."projectId" IS NULL AND m."clientId" = ${generalClientId} AND m."isInternalNote" = true)
          OR (m."projectId" IS NULL AND m."clientId" = ANY(${clientIds}::text[]) AND m."isInternalNote" = false)
          OR (m."projectId" = ANY(${projectIds}::text[]))
        )
    )
    SELECT s.key,
           COUNT(*)::int AS total,
           (COUNT(*) FILTER (
              WHERE (s."senderUserId" IS NULL OR s."senderUserId" <> ${userId})
                AND (r."lastReadAt" IS NULL OR s."createdAt" > r."lastReadAt")
           ))::int AS unread,
           (ARRAY_AGG(s.id ORDER BY s."createdAt" DESC))[1] AS "lastId"
    FROM scoped s
    LEFT JOIN ch_message_reads r ON r."clientId" = s.read_client AND r."userId" = ${userId}
    GROUP BY s.key
  `);
  const map = new Map<string, ChannelStat>();
  for (const r of rows) map.set(r.key, { total: Number(r.total), unread: Number(r.unread), lastId: r.lastId });
  return map;
}

/** The General team chat lives on a hidden per-account client record; create it on first use. */
export async function getOrCreateGeneralClient(accountId: string, email?: string) {
  const existing = await prisma.client.findFirst({
    where: { accountId, company: GENERAL_TEAM_COMPANY },
  });
  if (existing) return existing;
  return prisma.client.create({
    data: {
      accountId,
      name: "General Agency Team",
      email: email || "general-team@agency.local",
      company: GENERAL_TEAM_COMPANY,
    },
  });
}
