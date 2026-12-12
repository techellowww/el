import { NextResponse } from 'next/server';
import { requireSession } from "@/lib/api";
import { prisma } from '@/lib/prisma';
import { getChannelStats, getOrCreateGeneralClient } from '@/services/chatStats';
import { EXCLUDE_GENERAL_TEAM } from "@/constants";
import { employeeProjectWhere } from "@/lib/auth/access";

// GET /api/chat/conversations -> Returns list of conversations accessible to the user with unread counts & last messages
export async function GET(request: Request) {
  const user = await requireSession(request);
  if (user instanceof NextResponse) return user;

  try {
    // Query accessible clients and projects for this tenant account
    const clientWhere: any = {
      accountId: user.accountId,
      ...EXCLUDE_GENERAL_TEAM,
      isActive: true,
    };
    if (user.role === 'EMPLOYEE') {
      clientWhere.assignments = {
        some: { userId: user.userId },
      };
    }

    const [generalClient, accessibleClients] = await Promise.all([
      getOrCreateGeneralClient(user.accountId, user.email),
      prisma.client.findMany({
        where: clientWhere,
        orderBy: { name: 'asc' },
        include: {
          projects: {
            where: { isActive: true, ...(user.role === 'EMPLOYEE' ? employeeProjectWhere(user.userId) : {}) },
            orderBy: { name: 'asc' },
          },
        },
      }),
    ]);

    // Totals, unread counts and newest message for every channel in one query, then the newest messages in one more
    const stats = await getChannelStats({
      accountId: user.accountId,
      userId: user.userId,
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
    const generalLastMsg = generalStat.last;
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
            senderId: generalLastMsg.senderUserId || '',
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
      const clientLastMsg = clientStat.last;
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
        const projLastMsg = projStat.last;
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

    return NextResponse.json({
      success: true,
      conversations: conversationList,
    });
  } catch (err: any) {
    console.error('Failed to get conversations:', err);
    return NextResponse.json({ error: err.message || 'Failed to fetch conversations' }, { status: 500 });
  }
}

