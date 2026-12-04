import { prisma } from "@/lib/prisma";
import { getClientByPortalToken } from "@/lib/auth";
import {
  CLIENT_MESSAGES_PER_MINUTE,
  MESSAGE_EDIT_WINDOW_MS,
  assertChatRateLimit,
  formatStaffMessage,
  notifyChatServer,
  portalAttachmentPath,
  validateAttachment,
} from "@/services/chatShared";
import { GENERAL_TEAM_COMPANY } from "@/constants";

/**
 * Client-facing chat access via portal token:
 * - Identifies client by portal token without login
 * - Name taken from client record, never typed in
 * - Rate limit: 20 msgs / min (database-backed so it holds across server instances)
 */
export async function postClientMessage(params: {
  portalToken: string;
  content: string;
  projectId?: string;
  attachmentUrl?: string;
  attachmentName?: string;
  attachmentSize?: number;
}) {
  const client = await getClientByPortalToken(params.portalToken);

  await assertChatRateLimit(
    { accountId: client.accountId, clientId: client.id, senderType: "CLIENT" },
    CLIENT_MESSAGES_PER_MINUTE
  );

  const attachment = validateAttachment({ attachmentUrl: params.attachmentUrl, attachmentName: params.attachmentName });
  const content = (params.content || "").trim() || attachment?.name || "";
  if (!content) throw new Error("Message content or file attachment is required");

  // Ensure project strictly belongs to this client and account
  let validProjectId: string | null = null;
  if (params.projectId) {
    const proj = await prisma.project.findFirst({
      where: { id: params.projectId, clientId: client.id, accountId: client.accountId },
      select: { id: true },
    });
    if (proj) validProjectId = proj.id;
  }

  const message = await prisma.message.create({
    data: {
      accountId: client.accountId,
      clientId: client.id,
      projectId: validProjectId,
      senderType: "CLIENT",
      clientSenderName: client.name,
      content,
      attachmentUrl: attachment?.dataUrl || null,
      attachmentName: attachment?.name || null,
      attachmentSize: attachment?.size || null,
      isInternalNote: false,
    },
  });

  // Real-time broadcast to agency team via chat server
  const conversationId = validProjectId || client.id;
  notifyChatServer({
    accountId: client.accountId,
    conversationId,
    message: formatStaffMessage({ ...message, client }, conversationId),
  });

  return {
    message: {
      id: message.id,
      content: message.content,
      senderType: message.senderType,
      createdAt: message.createdAt,
      attachmentUrl: message.attachmentUrl ? portalAttachmentPath(params.portalToken, message.id) : null,
      attachmentName: message.attachmentName,
    },
    client: { id: client.id, name: client.name },
  };
}

/**
 * Get chat messages for a client portal token:
 * Client only sees non-internal messages (internal notes stay hidden from clients).
 */
export async function getClientMessages(portalToken: string, options: { markRead?: boolean } = {}) {
  const client = await getClientByPortalToken(portalToken);

  // The client has the chat open: record that they have read up to now (used for the 10-minute unread email)
  if (options.markRead) {
    const existingRead = await prisma.messageRead.findFirst({
      where: { clientId: client.id, isClient: true, userId: null },
      select: { id: true },
    });
    if (existingRead) {
      await prisma.messageRead.update({ where: { id: existingRead.id }, data: { lastReadAt: new Date() } });
    } else {
      await prisma.messageRead.create({
        data: { accountId: client.accountId, clientId: client.id, userId: null, isClient: true, lastReadAt: new Date() },
      });
    }
  }

  const newestFirst = await prisma.message.findMany({
    where: {
      accountId: client.accountId,
      clientId: client.id,
      isInternalNote: false,
    },
    orderBy: { createdAt: "desc" },
    take: 300,
    select: {
      id: true,
      content: true,
      isDeleted: true,
      senderType: true,
      clientSenderName: true,
      attachmentName: true,
      attachmentSize: true,
      // Only whether an attachment exists; the bytes are served by the attachment route
      attachmentUrl: false,
      createdAt: true,
      editedAt: true,
      senderUser: { select: { id: true, name: true, role: true } },
    },
  });
  const withAttachment = await prisma.message.findMany({
    where: { id: { in: newestFirst.map((m: any) => m.id) }, attachmentUrl: { not: null } },
    select: { id: true },
  });
  const hasAttachment = new Set(withAttachment.map((m: any) => m.id));
  const messages = newestFirst.reverse();

  return {
    client: {
      id: client.id,
      name: client.name,
      company: client.company,
      projects: client.projects,
    },
    messages: messages.map((m: any) => ({
      id: m.id,
      content: m.isDeleted ? "This message was deleted." : m.content,
      isDeleted: m.isDeleted,
      senderType: m.senderType,
      senderName: m.senderType === "CLIENT" ? m.clientSenderName || client.name : m.senderUser?.name || "Agency Team",
      attachmentUrl: !m.isDeleted && hasAttachment.has(m.id) ? portalAttachmentPath(portalToken, m.id) : null,
      attachmentName: !m.isDeleted && hasAttachment.has(m.id) ? m.attachmentName || "attachment" : null,
      createdAt: m.createdAt,
      editedAt: m.editedAt,
    })),
  };
}

/**
 * Staff edit message (Section 9: "Allow editing for 5 minutes after sending."):
 * only the author, only within 5 minutes, and never to empty content.
 */
export async function editMessage(params: {
  messageId: string;
  accountId: string;
  userId: string;
  isAdmin: boolean;
  newContent: string;
}) {
  const newContent = (params.newContent || "").trim();
  if (!newContent) throw new Error("Message content cannot be empty.");

  const message = await prisma.message.findFirst({
    where: { id: params.messageId, accountId: params.accountId },
  });

  if (!message || message.isDeleted) {
    throw new Error("Message not found or has been deleted.");
  }

  if (message.senderType !== "TEAM" || message.senderUserId !== params.userId) {
    throw new Error("You can only edit your own messages.");
  }

  if (Date.now() - new Date(message.createdAt).getTime() > MESSAGE_EDIT_WINDOW_MS) {
    throw new Error("Messages can only be edited within 5 minutes of sending.");
  }

  const updated = await prisma.message.update({
    where: { id: params.messageId },
    data: { content: newContent, editedAt: new Date() },
    include: {
      senderUser: { select: { id: true, name: true, role: true } },
      client: { select: { id: true, name: true, company: true } },
    },
  });

  return updated;
}

/**
 * Soft delete: hides message but keeps in database (Section 9)
 */
export async function deleteMessage(messageId: string, accountId: string, userId: string, isAdmin: boolean) {
  const message = await prisma.message.findFirst({
    where: { id: messageId, accountId },
  });

  if (!message || message.isDeleted) throw new Error("Message not found");
  if (message.senderUserId !== userId && !isAdmin) {
    throw new Error("You can only delete your own messages");
  }

  return prisma.message.update({
    where: { id: messageId },
    data: { isDeleted: true },
  });
}

/** Conversation id the chat UI uses for a stored message. */
export async function conversationIdForMessage(m: { clientId: string; projectId: string | null; accountId: string }) {
  if (m.projectId) return m.projectId;
  const general = await prisma.client.findFirst({
    where: { id: m.clientId, accountId: m.accountId, company: GENERAL_TEAM_COMPANY },
    select: { id: true },
  });
  return general ? "general" : m.clientId;
}
