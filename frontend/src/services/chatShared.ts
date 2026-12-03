import { prisma } from "@/lib/db";
import { getInternalApiSecret } from "@/lib/auth/token";

/** Maximum chat attachment size (Section 9: files up to 10 MB). */
export const CHAT_ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024;

/** Messages per minute per sender (Section 9). */
export const CLIENT_MESSAGES_PER_MINUTE = 20;
export const STAFF_MESSAGES_PER_MINUTE = 30;

/** Staff may edit their own message for 5 minutes after sending (Section 9). */
export const MESSAGE_EDIT_WINDOW_MS = 5 * 60 * 1000;

const ALLOWED_ATTACHMENT_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
  "application/pdf",
  "text/plain",
  "text/csv",
  "application/zip",
  "application/x-zip-compressed",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
]);

export class ChatValidationError extends Error {
  status = 400;
}

export class ChatRateLimitError extends Error {
  status = 429;
}

export interface ValidatedAttachment {
  dataUrl: string;
  name: string;
  size: number;
  mimeType: string;
}

/**
 * Attachments are uploaded inline as base64 data URLs and stored in Message.attachmentUrl.
 * Arbitrary external URLs (javascript:, tracking links, other hosts) are rejected.
 * Files are served back only through the authenticated attachment routes.
 */
export function validateAttachment(input: {
  attachmentUrl?: unknown;
  attachmentName?: unknown;
}): ValidatedAttachment | null {
  const raw = input.attachmentUrl;
  if (raw === undefined || raw === null || raw === "") return null;
  if (typeof raw !== "string") throw new ChatValidationError("Invalid attachment.");
  const match = /^data:([a-z0-9.+\-\/]+);base64,([A-Za-z0-9+/=\s]+)$/i.exec(raw);
  if (!match) {
    throw new ChatValidationError("Attachments must be uploaded as files (external links are not accepted).");
  }
  const mimeType = match[1].toLowerCase();
  if (!ALLOWED_ATTACHMENT_TYPES.has(mimeType)) {
    throw new ChatValidationError("This file type is not allowed.");
  }
  const base64 = match[2].replace(/\s/g, "");
  const padding = base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0;
  const size = Math.floor((base64.length * 3) / 4) - padding;
  if (size <= 0) throw new ChatValidationError("The attached file is empty.");
  if (size > CHAT_ATTACHMENT_MAX_BYTES) throw new ChatValidationError("File attachment exceeds 10 MB limit.");
  let name = typeof input.attachmentName === "string" ? input.attachmentName : "attachment";
  name = name.replace(/[\r\n"\\/]/g, "_").trim().slice(0, 200) || "attachment";
  return { dataUrl: `data:${mimeType};base64,${base64}`, name, size, mimeType };
}

/** Decode a stored data-URL attachment for download. */
export function decodeStoredAttachment(attachmentUrl: string | null | undefined): { mimeType: string; bytes: Buffer } | null {
  if (!attachmentUrl) return null;
  const match = /^data:([a-z0-9.+\-\/]+);base64,(.+)$/i.exec(attachmentUrl);
  if (!match) return null;
  return { mimeType: match[1].toLowerCase(), bytes: Buffer.from(match[2], "base64") };
}

/**
 * Database-backed rate limit (works across serverless instances, unlike an in-memory map).
 */
export async function assertChatRateLimit(
  where: { accountId: string; senderUserId?: string; clientId?: string; senderType: "TEAM" | "CLIENT" },
  maxPerMinute: number
) {
  const since = new Date(Date.now() - 60_000);
  const count = await prisma.message.count({
    where: {
      accountId: where.accountId,
      senderType: where.senderType,
      ...(where.senderUserId ? { senderUserId: where.senderUserId } : {}),
      ...(where.clientId ? { clientId: where.clientId } : {}),
      createdAt: { gte: since },
    },
  });
  if (count >= maxPerMinute) {
    throw new ChatRateLimitError(`Rate limit exceeded. You may only post up to ${maxPerMinute} messages per minute.`);
  }
}

/** Public URL of an attachment for staff (session-authenticated). */
export function staffAttachmentPath(messageId: string) {
  return `/api/chat/attachments/${messageId}`;
}

/** Public URL of an attachment for the client portal (portal-token-authenticated). */
export function portalAttachmentPath(portalToken: string, messageId: string) {
  return `/api/portal/${encodeURIComponent(portalToken)}/attachments/${messageId}`;
}

/** Shape of a message as the staff chat UI expects it. */
export function formatStaffMessage(m: any, conversationId: string) {
  const isClientMsg = m.senderType === "CLIENT";
  const senderName = isClientMsg
    ? m.clientSenderName || m.client?.name || "Client"
    : m.senderUser?.name || "Team Member";
  const senderRole = isClientMsg ? "CLIENT" : m.senderUser?.role || "EMPLOYEE";
  const senderId = isClientMsg ? m.clientId || "client" : m.senderUserId || "";
  const createdAt = m.createdAt instanceof Date ? m.createdAt.toISOString() : String(m.createdAt);
  return {
    id: m.id,
    conversationId,
    content: m.content,
    message: m.content,
    senderId,
    senderType: m.senderType as "TEAM" | "CLIENT",
    clientSenderName: m.clientSenderName || m.client?.name || null,
    sender: { id: senderId, name: senderName, role: senderRole, employeeId: "" },
    isInternalNote: Boolean(m.isInternalNote) && conversationId !== "general",
    attachmentUrl: m.attachmentUrl && !m.isDeleted ? staffAttachmentPath(m.id) : null,
    attachmentName: m.attachmentUrl && !m.isDeleted ? m.attachmentName || "attachment" : null,
    attachmentSize: m.attachmentUrl && !m.isDeleted ? m.attachmentSize || null : null,
    isEdited: !!m.editedAt,
    isDeleted: Boolean(m.isDeleted),
    createdAt,
  };
}

/**
 * Push a message event to the Socket.IO chat server. The request is authenticated with the
 * internal API secret so that nobody else can inject (spoof) chat messages.
 */
export function notifyChatServer(payload: {
  accountId: string;
  conversationId: string;
  message: any;
  event?: "new_message" | "message_updated" | "message_deleted";
}) {
  try {
    const chatServerUrl =
      process.env.CHAT_SERVER_URL || process.env.NEXT_PUBLIC_CHAT_SERVER_URL || "http://localhost:5001";
    fetch(`${chatServerUrl}/api/internal/chat/broadcast`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-internal-secret": getInternalApiSecret() },
      body: JSON.stringify(payload),
    }).catch(() => {});
  } catch {}
}
