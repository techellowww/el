import { Server as HttpServer } from 'http';
import { Server as SocketIOServer, Socket } from 'socket.io';
import { prisma } from '../lib/prisma';
import { getChannelStats } from '../lib/chatStats';
import jwt from 'jsonwebtoken';

/** JWT secret shared with the Next.js app. There is deliberately no fallback value. */
function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error('JWT_SECRET is not configured');
  }
  return secret;
}

const GENERAL_CLIENT_COMPANY = '__INTERNAL_GENERAL_TEAM__';
const HISTORY_LIMIT = 100;
const STAFF_MESSAGES_PER_MINUTE = 30;
const MESSAGE_EDIT_WINDOW_MS = 5 * 60 * 1000;

export interface AuthenticatedUser {
  id: string;
  accountId: string;
  email: string;
  name: string;
  role: 'ADMIN' | 'EMPLOYEE';
}

export interface SocketData {
  user: AuthenticatedUser;
}

// Presence is tracked per account: accountId -> (userId -> { user, socketCount })
const onlineUsersByAccount = new Map<string, Map<string, { user: AuthenticatedUser; socketCount: number }>>();
let ioInstance: SocketIOServer | null = null;

// Per-conversation send queue so that a burst of messages is stored and broadcast in arrival order
const conversationQueues = new Map<string, Promise<unknown>>();
function enqueueForConversation<T>(key: string, task: () => Promise<T>): Promise<T> {
  const previous = conversationQueues.get(key) || Promise.resolve();
  const next = previous.catch(() => undefined).then(task);
  conversationQueues.set(key, next);
  next.finally(() => {
    if (conversationQueues.get(key) === next) conversationQueues.delete(key);
  }).catch(() => undefined);
  return next;
}

/** Socket.IO room for a conversation. The general channel is per account; client/project ids are globally unique. */
export function roomForConversation(accountId: string, conversationId: string) {
  return conversationId === 'general' ? `general:${accountId}` : `conv:${conversationId}`;
}

export function getSocketIOInstance(): SocketIOServer | null {
  return ioInstance;
}

export function broadcastChatMessage(
  accountId: string,
  conversationId: string,
  messageItem: any,
  event: 'new_message' | 'message_updated' | 'message_deleted' = 'new_message'
) {
  if (!ioInstance) return false;
  const target = ioInstance.to(roomForConversation(accountId, conversationId)).to(`admin:${accountId}`);
  if (event === 'message_deleted') {
    target.emit('message_deleted', { conversationId, messageId: messageItem?.id });
  } else {
    target.emit(event, { conversationId, message: messageItem });
  }
  return true;
}

function getOnlineUserList(accountId: string) {
  const accountUsers = onlineUsersByAccount.get(accountId);
  if (!accountUsers) return [];
  // No email addresses in presence payloads
  return Array.from(accountUsers.values()).map(({ user }) => ({
    id: user.id,
    name: user.name,
    role: user.role,
    employeeId: '',
  }));
}

function formatMessage(m: any, conversationId: string) {
  const isClientMsg = m.senderType === 'CLIENT';
  const senderName = isClientMsg
    ? (m.clientSenderName || m.client?.name || 'Client')
    : (m.senderUser?.name || 'Team Member');
  const senderRole = isClientMsg ? 'CLIENT' : (m.senderUser?.role || 'EMPLOYEE');
  const senderId = isClientMsg ? (m.clientId || 'client') : (m.senderUserId || '');
  const hasAttachment = Boolean(m.attachmentUrl) && !m.isDeleted;
  return {
    id: m.id,
    conversationId,
    content: m.content,
    message: m.content,
    senderId,
    senderType: m.senderType as 'TEAM' | 'CLIENT',
    clientSenderName: m.clientSenderName || m.client?.name || null,
    sender: { id: senderId, name: senderName, role: senderRole, employeeId: '' },
    isInternalNote: Boolean(m.isInternalNote) && conversationId !== 'general',
    attachmentUrl: hasAttachment ? `/api/chat/attachments/${m.id}` : null,
    attachmentName: hasAttachment ? (m.attachmentName || 'attachment') : null,
    attachmentSize: hasAttachment ? (m.attachmentSize || null) : null,
    isEdited: !!m.editedAt,
    isDeleted: Boolean(m.isDeleted),
    createdAt: m.createdAt.toISOString(),
  };
}

async function conversationIdForStoredMessage(m: { accountId: string; clientId: string; projectId: string | null }) {
  if (m.projectId) return m.projectId;
  const general = await prisma.client.findFirst({
    where: { id: m.clientId, accountId: m.accountId, company: GENERAL_CLIENT_COMPANY },
    select: { id: true },
  });
  return general ? 'general' : m.clientId;
}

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

async function markConversationAsRead(accountId: string, userId: string, conversationId: string) {
  try {
    if (!conversationId) return;
    let targetClientId: string | null = null;
    if (conversationId === 'general') {
      const generalClient = await getOrCreateGeneralClient(accountId);
      targetClientId = generalClient.id;
    } else {
      const proj = await prisma.project.findFirst({
        where: { id: conversationId, accountId },
      });
      if (proj) {
        targetClientId = proj.clientId;
      } else {
        const client = await prisma.client.findFirst({
          where: { id: conversationId, accountId },
        });
        if (client) {
          targetClientId = client.id;
        }
      }
    }

    if (targetClientId) {
      await prisma.messageRead.upsert({
        where: {
          clientId_userId: {
            clientId: targetClientId,
            userId,
          },
        },
        create: {
          accountId,
          clientId: targetClientId,
          userId,
          isClient: false,
          lastReadAt: new Date(),
        },
        update: {
          lastReadAt: new Date(),
        },
      });
    }
  } catch (err: any) {
    console.warn('[markConversationAsRead error]:', err.message);
  }
}

export function initChatSocketServer(httpServer: HttpServer) {
  const allowedOrigins = [
    process.env.CLIENT_URL,
    process.env.NEXT_PUBLIC_APP_URL,
    ...(process.env.CORS_ORIGINS || '').split(',').map((o) => o.trim()),
  ].filter(Boolean) as string[];
  const isProduction = process.env.NODE_ENV === 'production';

  const io = new SocketIOServer(httpServer, {
    cors: {
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        try {
          const url = new URL(origin);
          if (
            allowedOrigins.includes(origin) ||
            (!isProduction && (url.hostname === 'localhost' || url.hostname === '127.0.0.1'))
          ) {
            return callback(null, true);
          }
        } catch {}
        return callback(new Error('Origin not allowed'), false);
      },
      methods: ['GET', 'POST'],
      credentials: true,
    },
    pingTimeout: 30000,
    pingInterval: 25000,
  });

  ioInstance = io;

  // Authentication Middleware
  io.use(async (socket: Socket, next) => {
    try {
      const auth = socket.handshake.auth || {};
      // Explicit tokens must be short-lived socket tokens from /api/chat/socket-token
      let token: any = auth.token || null;
      let fromCookie = false;

      // Also try reading from cookies if token not in auth object
      if (!token && socket.handshake.headers.cookie) {
        const cookies = socket.handshake.headers.cookie.split(';').map((c) => c.trim());
        for (const cookie of cookies) {
          if (cookie.startsWith('ch_session=')) {
            token = decodeURIComponent(cookie.substring('ch_session='.length));
            fromCookie = true;
            break;
          }
          if (cookie.startsWith('el_token=')) {
            token = decodeURIComponent(cookie.substring('el_token='.length));
            fromCookie = true;
            break;
          }
        }
      }

      if (!token || typeof token !== 'string') {
        return next(new Error('Unauthorized: Authentication token is required'));
      }

      let decoded: any;
      try {
        decoded = jwt.verify(token, getJwtSecret());
      } catch (jwtErr: any) {
        console.warn('[Socket Auth] token rejected:', jwtErr?.message);
        return next(new Error('Unauthorized: Invalid or expired session token'));
      }
      // Cookie: a normal session token (no purpose). Explicit token: must be a socket token.
      if (fromCookie ? Boolean(decoded?.purpose) : decoded?.purpose !== 'socket') {
        return next(new Error('Unauthorized: Invalid token type'));
      }

      const userId = decoded?.id || decoded?.userId;
      if (!decoded || !userId) {
        return next(new Error('Unauthorized: Malformed token payload'));
      }

      const user = await prisma.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          accountId: true,
          email: true,
          name: true,
          role: true,
          isActive: true,
        },
      });

      if (!user || !user.isActive) {
        return next(new Error('Forbidden: Account not found or deactivated'));
      }

      socket.data.user = {
        id: user.id,
        accountId: user.accountId,
        email: user.email,
        name: user.name,
        role: user.role as 'ADMIN' | 'EMPLOYEE',
      };

      next();
    } catch (err: any) {
      console.error('[Socket Auth Error]:', err.message);
      next(new Error('Unauthorized: Authentication failed'));
    }
  });

  io.on('connection', async (socket: Socket) => {
    const user = socket.data.user as AuthenticatedUser;
    if (!user) {
      socket.disconnect();
      return;
    }

    console.log(`🔌 [Socket.io Connected] user=${user.id} role=${user.role} - Socket ID: ${socket.id}`);

    // Join account-wide and personal room
    socket.join(`account:${user.accountId}`);
    socket.join(`user:${user.id}`);
    socket.join(roomForConversation(user.accountId, 'general'));

    // Admins join an account-level admin room so they receive all client channel messages in real-time
    if (user.role === 'ADMIN') {
      socket.join(`admin:${user.accountId}`);
    }

    // Track online presence
    const accountRoom = `account:${user.accountId}`;
    let accountUsers = onlineUsersByAccount.get(user.accountId);
    if (!accountUsers) {
      accountUsers = new Map();
      onlineUsersByAccount.set(user.accountId, accountUsers);
    }
    const existing = accountUsers.get(user.id);
    if (existing) {
      existing.socketCount += 1;
    } else {
      accountUsers.set(user.id, { user, socketCount: 1 });
      io.to(accountRoom).emit('user_online', {
        id: user.id,
        name: user.name,
        role: user.role,
        employeeId: '',
      });
    }

    // Send initial list of online users (same account only) to the connected socket
    const onlineList = getOnlineUserList(user.accountId);
    socket.emit('presence_list', { onlineUsers: onlineList });
    io.to(accountRoom).emit('presence_update', { count: onlineList.length, onlineUsers: onlineList });

    // 1. Get Available Conversations with unread counts
    socket.on('get_conversations', async (ack?: (data: any) => void) => {
      try {
        // Query accessible clients and projects for this tenant account
        const clientWhere: any = {
          accountId: user.accountId,
          OR: [{ company: null }, { company: { not: '__INTERNAL_GENERAL_TEAM__' } }],
        };
        if (user.role === 'EMPLOYEE') {
          clientWhere.assignments = {
            some: { userId: user.id },
          };
        }

        const accessibleClients = await prisma.client.findMany({
          where: clientWhere,
          orderBy: { name: 'asc' },
          include: {
            projects: {
              orderBy: { name: 'asc' },
            },
          },
        });

        const generalClient = await getOrCreateGeneralClient(user.accountId, user.email);

        // Leave any previously joined client/project conversation rooms before re-joining current accessible channels
        const existingRooms = Array.from(socket.rooms);
        for (const r of existingRooms) {
          if (r.startsWith('conv:')) {
            socket.leave(r);
          }
        }

        // Auto-join socket to all accessible channels so background notifications arrive
        socket.join(roomForConversation(user.accountId, 'general'));
        for (const client of accessibleClients) {
          socket.join(`conv:${client.id}`);
          for (const proj of client.projects) {
            socket.join(`conv:${proj.id}`);
          }
        }

        // Totals, unread counts and newest message for every channel in one query, then the newest messages in one more
        const stats = await getChannelStats({
          accountId: user.accountId,
          userId: user.id,
          generalClientId: generalClient.id,
          clientIds: accessibleClients.map((c: any) => c.id),
          projectIds: accessibleClients.flatMap((c: any) => c.projects.map((p: any) => p.id)),
        });
        const lastIds = Array.from(stats.values()).map((v) => v.lastId).filter(Boolean) as string[];
        const lastMessages = lastIds.length
          ? await prisma.message.findMany({
              where: { id: { in: lastIds }, accountId: user.accountId },
              include: {
                senderUser: { select: { id: true, name: true, role: true } },
                client: { select: { id: true, name: true, company: true } },
              },
            })
          : [];
        const messageById = new Map<string, any>(lastMessages.map((m: any) => [m.id, m]));
        const statFor = (key: string) => {
          const st = stats.get(key);
          return { total: st?.total || 0, unread: st?.unread || 0, last: st?.lastId ? messageById.get(st.lastId) || null : null };
        };

        const conversationList: any[] = [];

        // 1. General Team Chat channel
        const generalStat = statFor(generalClient.id);
        const generalLastMsg: any = generalStat.last;
        const generalCount = generalStat.total;
        const generalUnread = generalStat.unread;

        conversationList.push({
          id: 'general',
          name: 'General Team Chat',
          title: 'General Team Chat',
          type: 'GENERAL',
          projectId: null,
          lastMessage: generalLastMsg
            ? {
                id: generalLastMsg.id,
                conversationId: 'general',
                content: generalLastMsg.content,
                message: generalLastMsg.content,
                senderId: generalLastMsg.senderUserId,
                senderType: generalLastMsg.senderType,
                clientSenderName: generalLastMsg.clientSenderName,
                sender: {
                  id: generalLastMsg.senderUser?.id || '',
                  name: generalLastMsg.senderUser?.name || 'Team Member',
                  role: generalLastMsg.senderUser?.role || 'EMPLOYEE',
                  employeeId: '',
                },
                isEdited: !!generalLastMsg.editedAt,
                isDeleted: generalLastMsg.isDeleted,
                createdAt: generalLastMsg.createdAt.toISOString(),
              }
            : null,
          totalMessages: generalCount,
          unreadCount: generalUnread,
          updatedAt: generalLastMsg?.createdAt.toISOString() || new Date().toISOString(),
        });

        // 2. Client Channels
        for (const client of accessibleClients) {
          const clientStat = statFor(client.id);
          const clientLastMsg: any = clientStat.last;
          const clientMsgCount = clientStat.total;
          const clientUnread = clientStat.unread;

          const isClientLast = clientLastMsg?.senderType === 'CLIENT';
          const clientSenderName = isClientLast
            ? (clientLastMsg?.clientSenderName || clientLastMsg?.client?.name || client.name)
            : (clientLastMsg?.senderUser?.name || 'Team Member');
          const clientSenderRole = isClientLast ? 'CLIENT' : (clientLastMsg?.senderUser?.role || 'EMPLOYEE');
          const clientSenderId = isClientLast ? client.id : (clientLastMsg?.senderUserId || '');

          conversationList.push({
            id: client.id,
            name: client.name,
            title: client.name + (client.company ? ` (${client.company})` : ''),
            type: 'CLIENT',
            projectId: null,
            lastMessage: clientLastMsg
              ? {
                  id: clientLastMsg.id,
                  conversationId: client.id,
                  content: clientLastMsg.content,
                  message: clientLastMsg.content,
                  senderId: clientSenderId,
                  senderType: clientLastMsg.senderType,
                  clientSenderName: clientLastMsg.clientSenderName || client.name,
                  sender: {
                    id: clientSenderId,
                    name: clientSenderName,
                    role: clientSenderRole,
                    employeeId: '',
                  },
                  isEdited: !!clientLastMsg.editedAt,
                  isDeleted: clientLastMsg.isDeleted,
                  createdAt: clientLastMsg.createdAt.toISOString(),
                }
              : null,
            totalMessages: clientMsgCount,
            unreadCount: clientUnread,
            updatedAt: clientLastMsg?.createdAt.toISOString() || client.updatedAt.toISOString(),
          });

          // 3. Project Channels under this Client
          for (const proj of client.projects) {
            const projStat = statFor(proj.id);
            const projLastMsg: any = projStat.last;
            const projMsgCount = projStat.total;
            const projUnread = projStat.unread;

            const isProjClientLast = projLastMsg?.senderType === 'CLIENT';
            const projSenderName = isProjClientLast
              ? (projLastMsg?.clientSenderName || projLastMsg?.client?.name || client.name)
              : (projLastMsg?.senderUser?.name || 'Team Member');
            const projSenderRole = isProjClientLast ? 'CLIENT' : (projLastMsg?.senderUser?.role || 'EMPLOYEE');
            const projSenderId = isProjClientLast ? client.id : (projLastMsg?.senderUserId || '');

            conversationList.push({
              id: proj.id,
              name: proj.name,
              title: `${proj.name} [${client.name}]`,
              type: 'PROJECT',
              projectId: proj.id,
              lastMessage: projLastMsg
                ? {
                    id: projLastMsg.id,
                    conversationId: proj.id,
                    content: projLastMsg.content,
                    message: projLastMsg.content,
                    senderId: projSenderId,
                    senderType: projLastMsg.senderType,
                    clientSenderName: projLastMsg.clientSenderName || client.name,
                    sender: {
                      id: projSenderId,
                      name: projSenderName,
                      role: projSenderRole,
                      employeeId: '',
                    },
                    isEdited: !!projLastMsg.editedAt,
                    isDeleted: projLastMsg.isDeleted,
                    createdAt: projLastMsg.createdAt.toISOString(),
                  }
                : null,
              totalMessages: projMsgCount,
              unreadCount: projUnread,
              updatedAt: projLastMsg?.createdAt.toISOString() || proj.updatedAt.toISOString(),
            });
          }
        }

        if (typeof ack === 'function') {
          ack({ success: true, conversations: conversationList });
        } else {
          socket.emit('conversations_list', { conversations: conversationList });
        }
      } catch (err: any) {
        console.error('[Socket get_conversations error]:', err);
        if (typeof ack === 'function') ack({ success: false, error: err.message });
      }
    });

    // 2. Join Conversation Room
    socket.on('join_room', async ({ conversationId }: { conversationId: string }, ack?: (data: any) => void) => {
      try {
        if (!conversationId) {
          socket.emit('error', { message: 'conversationId is required' });
          return;
        }

        // Employee access control: only staff assigned to this client can join/view
        if (user.role === 'EMPLOYEE' && conversationId !== 'general') {
          let targetClientId = conversationId;
          const proj = await prisma.project.findFirst({
            where: { id: conversationId, accountId: user.accountId },
            select: { clientId: true },
          });
          if (proj) {
            targetClientId = proj.clientId;
          } else {
            const client = await prisma.client.findFirst({
              where: { id: conversationId, accountId: user.accountId },
              select: { id: true },
            });
            if (!client) {
              if (typeof ack === 'function') ack({ success: false, error: 'Channel not found' });
              socket.emit('error', { message: 'Channel not found' });
              return;
            }
          }

          const assignment = await prisma.clientAssignment.findUnique({
            where: {
              clientId_userId: {
                clientId: targetClientId,
                userId: user.id,
              },
            },
          });

          if (!assignment) {
            const errorMsg = 'Access denied: You are not assigned to this client.';
            if (typeof ack === 'function') ack({ success: false, error: errorMsg });
            socket.emit('error', { message: errorMsg });
            return;
          }
        }

        socket.join(roomForConversation(user.accountId, conversationId));

        // Mark this conversation as read
        await markConversationAsRead(user.accountId, user.id, conversationId);

        // Fetch recent messages
        let messageWhere: any = {
          accountId: user.accountId,
          isDeleted: false,
        };

        if (conversationId === 'general') {
          const generalClient = await getOrCreateGeneralClient(user.accountId, user.email);
          messageWhere.clientId = generalClient.id;
          messageWhere.projectId = null;
          messageWhere.isInternalNote = true;
        } else {
          // Check if it's a project
          const proj = await prisma.project.findFirst({
            where: { id: conversationId, accountId: user.accountId },
          });
          if (proj) {
            messageWhere.projectId = proj.id;
          } else {
            // It's a client channel (internal notes are visible to staff, never to the client portal)
            const client = await prisma.client.findFirst({
              where: { id: conversationId, accountId: user.accountId, OR: [{ company: null }, { company: { not: GENERAL_CLIENT_COMPANY } }] },
              select: { id: true },
            });
            if (!client) {
              if (typeof ack === 'function') ack({ success: false, error: 'Channel not found' });
              return;
            }
            messageWhere.clientId = conversationId;
            messageWhere.projectId = null;
          }
        }

        // Newest N messages, delivered in chronological order
        const newestFirst = await prisma.message.findMany({
          where: messageWhere,
          orderBy: { createdAt: 'desc' },
          take: HISTORY_LIMIT,
          include: {
            senderUser: {
              select: { id: true, name: true, role: true },
            },
            client: {
              select: { id: true, name: true, company: true },
            },
          },
        });

        const formattedMessages = newestFirst.reverse().map((m) => formatMessage(m, conversationId));

        const historyPayload = {
          conversationId,
          messages: formattedMessages,
        };

        if (typeof ack === 'function') {
          ack({ success: true, ...historyPayload });
        }
        socket.emit('chat_history', historyPayload);
      } catch (err: any) {
        console.error('[Socket join_room error]:', err);
        socket.emit('error', { message: err.message || 'Failed to join conversation room' });
      }
    });

    // 3. Send Message
    socket.on(
      'send_message',
      async (
        data: {
          conversationId: string;
          content: string;
          attachmentUrl?: string;
          attachmentName?: string;
          isInternalNote?: boolean;
        },
        ack?: (data: any) => void
      ) => {
        // Serialize the whole send per conversation from the moment it arrives (lookups included), so a burst
        // of messages is validated, stored and broadcast strictly in the order the sockets delivered them.
        const queueKey = `${user.accountId}:${typeof data?.conversationId === 'string' ? data.conversationId : ''}`;
        return enqueueForConversation(queueKey, async () => {
        try {
          const { conversationId, content, attachmentUrl } = data || {};
          const text = typeof content === 'string' ? content.trim() : '';

          if (attachmentUrl) {
            // Files are uploaded through the authenticated REST endpoint, which validates type and size
            const errorMsg = 'Attachments must be uploaded with the file upload button.';
            if (typeof ack === 'function') ack({ success: false, error: errorMsg });
            return;
          }
          if (!conversationId || !text) {
            const errorMsg = 'Message content is required.';
            if (typeof ack === 'function') ack({ success: false, error: errorMsg });
            socket.emit('error', { message: errorMsg });
            return;
          }
          if (text.length > 10000) {
            if (typeof ack === 'function') ack({ success: false, error: 'Message is too long.' });
            return;
          }

          let targetClientId = '';
          let targetProjectId: string | null = null;
          let isInternalNote = false;

          if (conversationId === 'general') {
            const generalClient = await getOrCreateGeneralClient(user.accountId, user.email);
            targetClientId = generalClient.id;
            targetProjectId = null;
            isInternalNote = true;
          } else {
            const proj = await prisma.project.findFirst({
              where: { id: conversationId, accountId: user.accountId },
            });
            if (proj) {
              targetClientId = proj.clientId;
              targetProjectId = proj.id;
              isInternalNote = false;
            } else {
              const client = await prisma.client.findFirst({
                where: { id: conversationId, accountId: user.accountId, OR: [{ company: null }, { company: { not: GENERAL_CLIENT_COMPANY } }] },
              });
              if (!client) {
                if (typeof ack === 'function') ack({ success: false, error: 'Channel not found' });
                socket.emit('error', { message: 'Channel not found' });
                return;
              }
              targetClientId = client.id;
              targetProjectId = null;
              isInternalNote = false;
            }
          }

          // Employee access control: unassigned employees cannot post messages to this client
          if (user.role === 'EMPLOYEE' && conversationId !== 'general') {
            const assignment = await prisma.clientAssignment.findUnique({
              where: {
                clientId_userId: {
                  clientId: targetClientId,
                  userId: user.id,
                },
              },
            });

            if (!assignment) {
              const errorMsg = 'Access denied: You are not assigned to this client conversation.';
              if (typeof ack === 'function') ack({ success: false, error: errorMsg });
              socket.emit('error', { message: errorMsg });
              return;
            }
          }

          const recentCount = await prisma.message.count({
            where: {
              accountId: user.accountId,
              senderType: 'TEAM',
              senderUserId: user.id,
              createdAt: { gte: new Date(Date.now() - 60_000) },
            },
          });
          if (recentCount >= STAFF_MESSAGES_PER_MINUTE) {
            const errorMsg = `Rate limit exceeded. You may only post up to ${STAFF_MESSAGES_PER_MINUTE} messages per minute.`;
            if (typeof ack === 'function') ack({ success: false, error: errorMsg });
            return;
          }

          const internal = conversationId === 'general' ? true : data?.isInternalNote === true;
          const messageItem = await (async () => {
            const createdMsg = await prisma.message.create({
              data: {
                accountId: user.accountId,
                clientId: targetClientId,
                projectId: targetProjectId,
                senderType: 'TEAM',
                senderUserId: user.id,
                content: text,
                isInternalNote: internal,
              },
              include: {
                senderUser: { select: { id: true, name: true, role: true } },
              },
            });
            const item = formatMessage(createdMsg, conversationId);
            io.to(roomForConversation(user.accountId, conversationId)).to(`admin:${user.accountId}`).emit('new_message', {
              conversationId,
              message: item,
            });
            return item;
          })();

          // Sender automatically marks conversation as read
          await markConversationAsRead(user.accountId, user.id, conversationId);

          if (typeof ack === 'function') {
            ack({ success: true, message: messageItem });
          }
        } catch (err: any) {
          console.error('[Socket send_message error]:', err);
          socket.emit('error', { message: err.message || 'Failed to deliver message' });
        }
        });
      }
    );

    // Mark Conversation as Read
    socket.on(
      'mark_read',
      async ({ conversationId }: { conversationId: string }, ack?: (data: any) => void) => {
        try {
          if (user.role === 'EMPLOYEE' && conversationId !== 'general') {
            let targetClientId = conversationId;
            const proj = await prisma.project.findFirst({
              where: { id: conversationId, accountId: user.accountId },
              select: { clientId: true },
            });
            if (proj) {
              targetClientId = proj.clientId;
            }
            const assignment = await prisma.clientAssignment.findUnique({
              where: {
                clientId_userId: {
                  clientId: targetClientId,
                  userId: user.id,
                },
              },
            });
            if (!assignment) {
              if (typeof ack === 'function') ack({ success: false, error: 'Access denied' });
              return;
            }
          }
          await markConversationAsRead(user.accountId, user.id, conversationId);
          if (typeof ack === 'function') ack({ success: true, conversationId });
        } catch (err: any) {
          console.error('[Socket mark_read error]:', err);
          if (typeof ack === 'function') ack({ success: false, error: err.message });
        }
      }
    );

    // 4. Typing Indicator
    socket.on(
      'typing',
      async ({ conversationId, isTyping }: { conversationId: string; isTyping: boolean }) => {
        if (!conversationId) return;
        if (user.role === 'EMPLOYEE' && conversationId !== 'general') {
          let targetClientId = conversationId;
          const proj = await prisma.project.findFirst({
            where: { id: conversationId, accountId: user.accountId },
            select: { clientId: true },
          });
          if (proj) {
            targetClientId = proj.clientId;
          }
          const assignment = await prisma.clientAssignment.findUnique({
            where: {
              clientId_userId: {
                clientId: targetClientId,
                userId: user.id,
              },
            },
          });
          if (!assignment) return;
        }
        socket.to(roomForConversation(user.accountId, conversationId)).emit('user_typing', {
          conversationId,
          userId: user.id,
          userName: user.name,
          isTyping: Boolean(isTyping),
        });
      }
    );

    // 5. Edit Message (Author only)
    socket.on(
      'edit_message',
      async (
        { messageId, newContent }: { messageId: string; newContent: string },
        ack?: (data: any) => void
      ) => {
        try {
          const message = await prisma.message.findFirst({
            where: { id: messageId, accountId: user.accountId },
          });

          if (!message || message.isDeleted) {
            socket.emit('error', { message: 'Message not found or deleted' });
            return;
          }

          const trimmed = typeof newContent === 'string' ? newContent.trim() : '';
          if (!trimmed) {
            if (typeof ack === 'function') ack({ success: false, error: 'Message content cannot be empty.' });
            return;
          }
          if (message.senderType !== 'TEAM' || message.senderUserId !== user.id) {
            if (typeof ack === 'function') ack({ success: false, error: 'You can only edit your own messages' });
            socket.emit('error', { message: 'You can only edit your own messages' });
            return;
          }
          if (Date.now() - message.createdAt.getTime() > MESSAGE_EDIT_WINDOW_MS) {
            const errorMsg = 'Messages can only be edited within 5 minutes of sending.';
            if (typeof ack === 'function') ack({ success: false, error: errorMsg });
            socket.emit('error', { message: errorMsg });
            return;
          }

          const updated = await prisma.message.update({
            where: { id: messageId },
            data: {
              content: trimmed,
              editedAt: new Date(),
            },
            include: {
              senderUser: {
                select: { id: true, name: true, role: true },
              },
            },
          });

          const convId = await conversationIdForStoredMessage(updated);
          const messageItem = formatMessage(updated, convId);

          io.to(roomForConversation(user.accountId, convId)).to(`admin:${user.accountId}`).emit('message_updated', {
            conversationId: convId,
            message: messageItem,
          });

          if (typeof ack === 'function') ack({ success: true, message: messageItem });
        } catch (err: any) {
          console.error('[Socket edit_message error]:', err);
          socket.emit('error', { message: err.message || 'Failed to edit message' });
        }
      }
    );

    // 6. Delete Message (Author or Admin)
    socket.on(
      'delete_message',
      async ({ messageId }: { messageId: string }, ack?: (data: any) => void) => {
        try {
          const message = await prisma.message.findFirst({
            where: { id: messageId, accountId: user.accountId },
          });

          if (!message || message.isDeleted) {
            socket.emit('error', { message: 'Message not found' });
            return;
          }

          if (message.senderUserId !== user.id && user.role !== 'ADMIN') {
            socket.emit('error', { message: 'Unauthorized to delete this message' });
            return;
          }

          await prisma.message.update({
            where: { id: messageId },
            data: { isDeleted: true },
          });

          const convId = await conversationIdForStoredMessage(message);
          io.to(roomForConversation(user.accountId, convId)).to(`admin:${user.accountId}`).emit('message_deleted', {
            conversationId: convId,
            messageId,
          });

          if (typeof ack === 'function') ack({ success: true, messageId });
        } catch (err: any) {
          console.error('[Socket delete_message error]:', err);
          socket.emit('error', { message: err.message || 'Failed to delete message' });
        }
      }
    );

    // 7. Disconnection
    socket.on('disconnect', () => {
      console.log(`🔌 [Socket.io Disconnected] user=${user.id} - Socket ID: ${socket.id}`);
      const users = onlineUsersByAccount.get(user.accountId);
      const entry = users?.get(user.id);
      if (users && entry) {
        entry.socketCount -= 1;
        if (entry.socketCount <= 0) {
          users.delete(user.id);
          if (users.size === 0) onlineUsersByAccount.delete(user.accountId);
          const list = getOnlineUserList(user.accountId);
          io.to(accountRoom).emit('user_offline', { id: user.id });
          io.to(accountRoom).emit('presence_update', { count: list.length, onlineUsers: list });
        }
      }
    });
  });

  return io;
}
