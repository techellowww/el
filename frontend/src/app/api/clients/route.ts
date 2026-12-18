import { NextResponse } from "next/server";
import { requireSession } from "@/lib/api";
import { getAccessibleClients } from "@/lib/auth/access";
import { prisma } from "@/lib/prisma";
import { generateSecureToken, hashToken } from "@/lib/auth/token";
import { GENERAL_TEAM_COMPANY } from "@/constants";
import { cleanEmail, cleanPhone, cleanText, errorStatus, InputError, readJson } from "@/lib/validation";

export function extractClientChatLink(c: any): string | null {
  if (c?.chatLink) return c.chatLink;
  if (!c?.notes) return null;
  const match = c.notes.match(/(?:\[Chat Link\]|Chat Link|chatLink):\s*(https?:\/\/\S+|\S+)/i);
  return match ? match[1].trim() : null;
}

// GET /api/clients
// Active clients only: every one in the account for an Admin, assigned ones for an Employee.
// ?include=inactive (Admin, Clients page) adds the inactive ones.
export async function GET(request: Request) {
  const session = await requireSession(request);
  if (session instanceof NextResponse) return session;

  const includeInactive = new URL(request.url).searchParams.get("include") === "inactive";
  const clients = await getAccessibleClients(session, includeInactive);
  const enrichedClients = clients.map((c: any) => ({
    ...c,
    chatLink: (c as any).chatLink || extractClientChatLink(c),
  }));
  const responseData = { clients: enrichedClients };
  return NextResponse.json(responseData);
}

// POST /api/clients (Admin only)
export async function POST(request: Request) {
  const session = await requireSession(request, { admin: true });
  if (session instanceof NextResponse) return session;

  try {
    const body = await readJson(request);
    const { chatLink, assignedUserIds } = body;
    const name = cleanText(body.name, "Client name", { required: true });
    const email = cleanEmail(body.email, "Client email");
    const company = cleanText(body.company, "Company");
    const phone = cleanPhone(body.phone);
    const notes = cleanText(body.notes, "Notes", { max: 5000 });

    if (company === GENERAL_TEAM_COMPANY) {
      return NextResponse.json(
        { error: "Reserved company name cannot be used" },
        { status: 400 }
      );
    }

    // Only staff of this account can be assigned
    const requestedUsers = Array.isArray(assignedUserIds) ? assignedUserIds.filter((u: unknown): u is string => typeof u === "string") : [];
    const allowedUserIds = requestedUsers.length
      ? (await prisma.user.findMany({ where: { accountId: session.accountId, id: { in: requestedUsers } }, select: { id: true } })).map((u: any) => u.id)
      : [];

    // Generate random 64-char private portal token and hash it
    const rawPortalToken = "ch_live_" + generateSecureToken(32);
    const tokenHash = hashToken(rawPortalToken);

    let storedNotes = notes ? notes.trim() : "";
    if (chatLink && typeof chatLink === "string" && chatLink.trim()) {
      const linkTag = `[Chat Link]: ${chatLink.trim()}`;
      storedNotes = storedNotes ? `${storedNotes}\n${linkTag}` : linkTag;
    }

    // One client per email address in an account. The lock makes several quick clicks wait for each other,
    // so they cannot all pass the check before the first one is saved.
    const client = await prisma.$transaction(async (tx: any) => {
      await tx.$executeRawUnsafe("SELECT pg_advisory_xact_lock(hashtext($1))", `client-email:${session.accountId}:${email}`);
      const duplicate = await tx.client.findFirst({
        where: { accountId: session.accountId, email: { equals: email, mode: "insensitive" } },
        select: { id: true },
      });
      if (duplicate) throw new InputError("A client with this email already exists.", 409);
      return tx.client.create({
      data: {
        accountId: session.accountId,
        name,
        company: company || null,
        email,
        phone: phone || null,
        notes: storedNotes || null,
        portalTokenHash: tokenHash,
        portalTokenExpiresAt: new Date(Date.now() + 180 * 24 * 60 * 60 * 1000), // 180 days
        assignments: {
          create: allowedUserIds.map((userId: string) => ({
            accountId: session.accountId,
            userId,
          })),
        },
      },
      include: {
        assignments: {
          include: {
            user: { select: { id: true, name: true, email: true, role: true } },
          },
        },
      },
    });
    });

    if (chatLink && typeof chatLink === "string" && chatLink.trim()) {
      try {
        await prisma.$executeRawUnsafe(
          'UPDATE ch_clients SET "chatLink" = $1 WHERE id = $2',
          chatLink.trim(),
          client.id
        );
      } catch {}
    }

    // Write audit log
    await prisma.auditLog.create({
      data: {
        accountId: session.accountId,
        userId: session.userId,
        action: "CREATE",
        entityType: "CLIENT",
        entityId: client.id,
        details: JSON.stringify({ name: client.name, email: client.email }),
      },
    });


    return NextResponse.json({
      client: {
        ...client,
        chatLink: chatLink?.trim() || null,
      },
      rawPortalToken, // Returned once upon creation so admin can copy the client link
      portalUrl: `/portal/${rawPortalToken}`,
    });
  } catch (error: any) {
    const { status, error: message } = errorStatus(error, "Failed to create client");
    if (status >= 500) console.error("Create client error:", error);
    return NextResponse.json({ error: message }, { status });
  }
}
