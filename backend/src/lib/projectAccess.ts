import { prisma } from './prisma';

/** Projects an employee may see. Copy of employeeProjectWhere in frontend/src/lib/auth/access.ts (keep the two in step). */
export function employeeProjectWhere(userId: string) {
  return {
    OR: [
      { client: { assignments: { some: { userId, allProjects: true } } } },
      { assignments: { some: { userId } } },
    ],
  };
}

/** May this employee use the conversation (a client id or a project id)? */
export async function employeeCanUseConversation(
  user: { id: string; accountId: string },
  conversationId: string
): Promise<boolean> {
  const project = await prisma.project.count({
    where: { id: conversationId, accountId: user.accountId, ...employeeProjectWhere(user.id) },
  });
  if (project > 0) return true;
  const client = await prisma.clientAssignment.count({
    where: { clientId: conversationId, accountId: user.accountId, userId: user.id },
  });
  return client > 0;
}
