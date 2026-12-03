import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import { editMessage, deleteMessage, conversationIdForMessage } from "@/lib/server/chatService";
import { prisma } from "@/lib/prisma";
import {
  STAFF_MESSAGES_PER_MINUTE,
  assertChatRateLimit,
  formatStaffMessage,
  notifyChatServer,
  validateAttachment,
} from "@/services/chatShared";

const HISTORY_LIMIT = 100;

async function getOrCreateGeneralClient(accountId: string, email?: string) {
  let genClient = await prisma.client.findFirst({
    where: { accountId, company: '__INTERNAL_GENERAL_TEAM__' },
  });
  if (!genClient) {
    genClient = await prisma.client.create({
      data: {
        accountId,
        name: 'General Agency Team',
        email: email || 'general-team@agency.local',
        company: '__INTERNAL_GENERAL_TEAM__',
      },
    });
  }
  return genClient;
}

type ResolvedChannel =
  | { ok: true; clientId: string; projectId: string | null; isGeneral: boolean }
  | { ok: false; status: number; error: string };

/** Resolve a conversation id to its client/project and enforce employee assignment. */
async function resolveChannel(session: { accountId: string; userId: string; role: string; email?: string }, conversationId: string): Promise<ResolvedChannel> {
  if (conversationId === "general") {
    const generalClient = await getOrCreateGeneralClient(session.accountId, session.email);
    return { ok: true, clientId: generalClient.id, projectId: null, isGeneral: true };
  }
  let clientId = "";
  let projectId: string | null = null;
  const proj = await prisma.project.findFirst({
    where: { id: conversationId, accountId: session.accountId },
    select: { id: true, clientId: true },
  });
  if (proj) {
    clientId = proj.clientId;
    projectId = proj.id;
  } else {
    const client = await prisma.client.findFirst({
      where: { id: conversationId, accountId: session.accountId, OR: [{ company: null }, { company: { not: '__INTERNAL_GENERAL_TEAM__' } }] },
      select: { id: true },
    });
    if (!client) return { ok: false, status: 404, error: "Channel not found" };
    clientId = client.id;
  }
  if (session.role === "EMPLOYEE") {
    const assignment = await prisma.clientAssignment.findUnique({
      where: { clientId_userId: { clientId, userId: session.userId } },
    });
    if (!assignment) {
      return { ok: false, status: 403, error: "Access denied: You are not assigned to this client conversation." };
    }
  }
  return { ok: true, clientId, projectId, isGeneral: false };
}

async function markRead(accountId: string, clientId: string, userId: string) {
  await prisma.messageRead.upsert({
    where: { clientId_userId: { clientId, userId } },
    create: { accountId, clientId, userId, isClient: false, lastReadAt: new Date() },
    update: { lastReadAt: new Date() },
  });
}

// GET /api/chat/messages?conversationId=... -> Fetch the most recent messages for a conversation
export async function GET(request: Request) {
  const session = await getSessionUser(request);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const conversationId = searchParams.get("conversationId");

    if (!conversationId) {
      return NextResponse.json({ error: "conversationId is required" }, { status: 400 });
    }

    const channel = await resolveChannel(session, conversationId);
    if (!channel.ok) return NextResponse.json({ error: channel.error }, { status: channel.status });

    // Client channel: messages without a project (client posts + team replies + internal notes).
    // Project channel: every message of that project. General: the internal team channel.
    const where: any = {
      accountId: session.accountId,
      clientId: channel.clientId,
      projectId: channel.projectId,
      isDeleted: false,
    };
    if (channel.isGeneral) where.isInternalNote = true;

    // Newest N messages, returned in chronological order
    const newestFirst = await prisma.message.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: HISTORY_LIMIT,
      include: {
        senderUser: { select: { id: true, name: true, role: true } },
        client: { select: { id: true, name: true, company: true } },
      },
    });
    const messages = newestFirst.reverse().map((m: any) => formatStaffMessage(m, conversationId));

    await markRead(session.accountId, channel.clientId, session.userId);

    return NextResponse.json({ success: true, conversationId, messages });
  } catch (err: any) {
    console.error("Failed to load messages:", err);
    return NextResponse.json({ error: "Failed to load messages" }, { status: 500 });
  }
}

// POST /api/chat/messages -> Send message (optionally with a file attachment, or as an internal note)
export async function POST(request: Request) {
  const session = await getSessionUser(request);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json().catch(() => ({}));
    const { conversationId, content, attachmentUrl, attachmentName } = body || {};
    const wantsInternalNote = body?.isInternalNote === true || body?.internalNote === true;

    let attachment;
    try {
      attachment = validateAttachment({ attachmentUrl, attachmentName });
    } catch (err: any) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }

    const text = typeof content === "string" ? content.trim() : "";
    if (!conversationId || (!text && !attachment)) {
      return NextResponse.json({ error: "conversationId and content are required." }, { status: 400 });
    }
    if (text.length > 10000) {
      return NextResponse.json({ error: "Message is too long." }, { status: 400 });
    }

    const channel = await resolveChannel(session, conversationId);
    if (!channel.ok) return NextResponse.json({ error: channel.error }, { status: channel.status });

    try {
      await assertChatRateLimit(
        { accountId: session.accountId, senderUserId: session.userId, senderType: "TEAM" },
        STAFF_MESSAGES_PER_MINUTE
      );
    } catch (err: any) {
      return NextResponse.json({ error: err.message }, { status: 429 });
    }

    const createdMsg = await prisma.message.create({
      data: {
        accountId: session.accountId,
        clientId: channel.clientId,
        projectId: channel.projectId,
        senderType: "TEAM",
        senderUserId: session.userId,
        content: text || attachment?.name || "Attachment",
        attachmentUrl: attachment?.dataUrl || null,
        attachmentName: attachment?.name || null,
        attachmentSize: attachment?.size || null,
        // The general channel is always internal; in client/project channels an internal note is hidden from the client
        isInternalNote: channel.isGeneral ? true : wantsInternalNote,
      },
      include: {
        senderUser: { select: { id: true, name: true, role: true } },
        client: { select: { id: true, name: true, company: true } },
      },
    });

    const messageItem = formatStaffMessage(createdMsg, conversationId);
    await markRead(session.accountId, channel.clientId, session.userId);

    notifyChatServer({ accountId: session.accountId, conversationId, message: messageItem });

    return NextResponse.json({ success: true, message: messageItem });
  } catch (err: any) {
    console.error("Failed to send message:", err);
    return NextResponse.json({ error: "Failed to send message" }, { status: 500 });
  }
}

// PATCH /api/chat/messages -> Edit own message (within 5 minutes)
export async function PATCH(request: Request) {
  const session = await getSessionUser(request);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const messageId = body.messageId || body.id;
    const newContent = body.newContent || body.content;

    if (!messageId || typeof newContent !== "string" || !newContent.trim()) {
      return NextResponse.json({ error: "Message ID and content are required" }, { status: 400 });
    }

    const updated = await editMessage({
      messageId,
      accountId: session.accountId,
      userId: session.userId,
      isAdmin: session.role === "ADMIN",
      newContent: newContent.trim(),
    });

    const conversationId = await conversationIdForMessage(updated);
    const messageItem = formatStaffMessage(updated, conversationId);
    notifyChatServer({ accountId: session.accountId, conversationId, message: messageItem, event: "message_updated" });

    return NextResponse.json({ message: messageItem });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || "Failed to edit message" }, { status: 400 });
  }
}

// DELETE /api/chat/messages -> Soft delete message
export async function DELETE(request: Request) {
  const session = await getSessionUser(request);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const messageId = searchParams.get("id") || searchParams.get("messageId");

    if (!messageId) {
      return NextResponse.json({ error: "Message ID is required" }, { status: 400 });
    }

    const deleted = await deleteMessage(messageId, session.accountId, session.userId, session.role === "ADMIN");
    const conversationId = await conversationIdForMessage(deleted);
    notifyChatServer({
      accountId: session.accountId,
      conversationId,
      message: { id: messageId },
      event: "message_deleted",
    });

    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || "Failed to delete message" }, { status: 400 });
  }
}
