import { NextResponse } from 'next/server';
import { getAuthUser } from '@/lib/server/auth';
import { prisma } from '@/lib/prisma';
import { getChannelStats, getOrCreateGeneralClient } from '@/lib/server/chatStats';

// GET /api/chat/unread -> Returns real-time unread counts per channel and total for authenticated user
export async function GET(request: Request) {
  const user = await getAuthUser(request);
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    // Query accessible clients and projects for this user
    const clientWhere: any = {
      accountId: user.accountId,
      OR: [{ company: null }, { company: { not: '__INTERNAL_GENERAL_TEAM__' } }],
    };
    if (user.role === 'EMPLOYEE') {
      clientWhere.assignments = {
        some: { userId: user.id },
      };
    }

    const [generalClient, accessibleClients] = await Promise.all([
      getOrCreateGeneralClient(user.accountId, user.email),
      prisma.client.findMany({
        where: clientWhere,
        select: { id: true, projects: { select: { id: true } } },
      }),
    ]);

    // One query for every channel's unread count
    const projectIds = accessibleClients.flatMap((c: any) => c.projects.map((p: any) => p.id));
    const stats = await getChannelStats({
      accountId: user.accountId,
      userId: user.id,
      generalClientId: generalClient.id,
      clientIds: accessibleClients.map((c: any) => c.id),
      projectIds,
    });

    const unreadCounts: Record<string, number> = { general: stats.get(generalClient.id)?.unread || 0 };
    for (const client of accessibleClients) {
      unreadCounts[client.id] = stats.get(client.id)?.unread || 0;
      for (const proj of client.projects) unreadCounts[proj.id] = stats.get(proj.id)?.unread || 0;
    }

    const totalUnreadCount = Object.values(unreadCounts).reduce((acc, c) => acc + (c || 0), 0);

    return NextResponse.json({
      success: true,
      totalUnreadCount,
      unreadCounts,
    });
  } catch (err: any) {
    console.error('Failed to get chat unread counts:', err);
    return NextResponse.json({ error: err.message || 'Failed to fetch unread counts' }, { status: 500 });
  }
}

// POST /api/chat/unread -> Marks a conversation as read in DB
export async function POST(request: Request) {
  const user = await getAuthUser(request);
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await request.json();
    const { conversationId } = body || {};

    if (!conversationId) {
      return NextResponse.json({ error: 'conversationId is required' }, { status: 400 });
    }

    let targetClientId: string | null = null;
    if (conversationId === 'general') {
      const generalClient = await getOrCreateGeneralClient(user.accountId, user.email);
      targetClientId = generalClient.id;
    } else {
      const proj = await prisma.project.findFirst({
        where: { id: conversationId, accountId: user.accountId },
      });
      if (proj) {
        targetClientId = proj.clientId;
      } else {
        const client = await prisma.client.findFirst({
          where: { id: conversationId, accountId: user.accountId },
        });
        if (client) {
          targetClientId = client.id;
        }
      }
    }

    if (targetClientId) {
      // Access control check for employees: unassigned staff cannot access or mark unassigned client channels as read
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
          return NextResponse.json({ error: 'Forbidden: You are not assigned to this client' }, { status: 403 });
        }
      }

      await prisma.messageRead.upsert({
        where: {
          clientId_userId: {
            clientId: targetClientId,
            userId: user.id,
          },
        },
        create: {
          accountId: user.accountId,
          clientId: targetClientId,
          userId: user.id,
          isClient: false,
          lastReadAt: new Date(),
        },
        update: {
          lastReadAt: new Date(),
        },
      });
    }

    return NextResponse.json({
      success: true,
      conversationId,
      clearedAt: new Date().toISOString(),
    });
  } catch (err: any) {
    console.error('Failed to mark conversation read:', err);
    return NextResponse.json({ error: err.message || 'Failed to mark read' }, { status: 500 });
  }
}
