import { prisma } from '@/lib/prisma';

// Sub tasks go through the Prisma client, never raw SQL with a fixed schema name, so they work
// whatever schema DATABASE_URL points at (a hosted database often uses "public" instead of "clienthub").

export interface SubProject {
  id: string;
  projectId: string;
  accountId: string;
  name: string;
  description: string | null;
  stage: string;
  budgetHours: number | null;
  createdAt: string;
  updatedAt: string;
}

/** API shape of a sub task row. */
function toSubProject(sp: any): SubProject {
  return {
    id: sp.id,
    projectId: sp.projectId,
    accountId: sp.accountId,
    name: sp.name,
    description: sp.description,
    stage: sp.stage,
    budgetHours: sp.budgetHours !== null ? Number(sp.budgetHours) : null,
    createdAt: sp.createdAt instanceof Date ? sp.createdAt.toISOString() : String(sp.createdAt),
    updatedAt: sp.updatedAt instanceof Date ? sp.updatedAt.toISOString() : String(sp.updatedAt),
  };
}

/**
 * Retrieves all sub tasks (SubProject rows) belonging to a specific project.
 */
export async function getSubProjectsByProject(projectId: string): Promise<SubProject[]> {
  try {
    const subProjects = await prisma.subProject.findMany({
      where: { projectId },
      orderBy: { createdAt: 'desc' },
    });
    return subProjects.map(toSubProject);
  } catch (err: any) {
    console.error(`[SubProjectService] Error fetching subprojects for ${projectId}:`, err?.message);
    return [];
  }
}

/**
 * Creates a new sub task within a project.
 */
export async function createSubProject(data: {
  projectId: string;
  accountId: string;
  name: string;
  description?: string | null;
  stage?: string;
  budgetHours?: number | null;
}): Promise<SubProject> {
  const created = await prisma.subProject.create({
    data: {
      projectId: data.projectId,
      accountId: data.accountId,
      name: data.name.trim(),
      description: data.description?.trim() || null,
      stage: data.stage?.trim() || 'IN_PROGRESS',
      budgetHours: data.budgetHours !== undefined && data.budgetHours !== null ? Number(data.budgetHours) : null,
    },
  });
  return toSubProject(created);
}

/**
 * Updates an existing sub task.
 */
export async function updateSubProject(
  id: string,
  accountId: string,
  data: {
    name?: string;
    description?: string | null;
    stage?: string;
    budgetHours?: number | null;
  }
): Promise<SubProject | null> {
  const current = await prisma.subProject.findFirst({ where: { id, accountId }, select: { id: true } });
  if (!current) return null;

  const updated = await prisma.subProject.update({
    where: { id },
    data: {
      ...(data.name !== undefined && { name: data.name.trim() }),
      ...(data.description !== undefined && { description: data.description?.trim() || null }),
      ...(data.stage !== undefined && { stage: data.stage.trim() }),
      ...(data.budgetHours !== undefined && {
        budgetHours: data.budgetHours !== null ? Number(data.budgetHours) : null,
      }),
    },
  });
  return toSubProject(updated);
}

/**
 * Deletes a sub task. Its time entries stay on the project, with the task name kept in their description.
 */
export async function deleteSubProject(id: string, accountId: string): Promise<boolean> {
  const task = await prisma.subProject.findFirst({ where: { id, accountId }, select: { name: true } });
  if (!task) return false;
  const tag = `[${task.name}]`;

  const entries = await prisma.timeEntry.findMany({
    where: { subProjectId: id, accountId },
    select: { id: true, description: true },
  });

  const deleted = await prisma.$transaction(async (tx: any) => {
    for (const e of entries) {
      const text = e.description || '';
      if (!text.includes(tag)) {
        await tx.timeEntry.update({ where: { id: e.id }, data: { description: `${tag} ${text}`.trim() } });
      }
    }
    // Deleting the task clears subProjectId on its entries (onDelete: SetNull)
    return tx.subProject.deleteMany({ where: { id, accountId } });
  });

  return deleted.count > 0;
}
