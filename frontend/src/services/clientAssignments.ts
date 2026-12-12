/** What an assigned employee may see of a client: every project (new ones too), or only the picked ones. */
export type ProjectAccess = { allProjects: boolean; projectIds: string[] };

/** Read `projectAccess` from a request body: { [userId or clientId]: { allProjects, projectIds } } */
export function readProjectAccess(body: any, key: string): ProjectAccess | null {
  const map = body?.projectAccess;
  const entry = map && typeof map === "object" && Object.prototype.hasOwnProperty.call(map, key) ? map[key] : null;
  if (!entry || typeof entry.allProjects !== "boolean") return null;
  const ids = Array.isArray(entry.projectIds) ? entry.projectIds : [];
  return { allProjects: entry.allProjects, projectIds: ids.filter((id: unknown) => typeof id === "string") };
}

/** Add or update one assignment. Without `access` an existing choice is kept, and a new one gets all projects. */
export async function saveAssignment(
  tx: any,
  params: { accountId: string; clientId: string; userId: string; access: ProjectAccess | null }
) {
  const { accountId, clientId, userId, access } = params;
  // Only projects of this client can be picked
  const picked: Array<{ id: string }> =
    access && !access.allProjects
      ? await tx.project.findMany({ where: { accountId, clientId, id: { in: access.projectIds } }, select: { id: true } })
      : [];
  await tx.clientAssignment.upsert({
    where: { clientId_userId: { clientId, userId } },
    create: { accountId, clientId, userId, allProjects: access?.allProjects ?? true, projects: { connect: picked } },
    update: access ? { allProjects: access.allProjects, projects: { set: picked } } : {},
  });
}

/** True when this assignment gives access to the project (null = the client's own channel or meeting). */
export function assignmentCovers(
  assignment: { allProjects: boolean; projects: Array<{ id: string }> },
  projectId: string | null
): boolean {
  return !projectId || assignment.allProjects || assignment.projects.some((p) => p.id === projectId);
}

/**
 * Project form "Team": employees who work on this project by name. Employees who see all of the client's
 * projects are left as they are. A ticked employee who is not on the client yet is added to it with this
 * project only. Returns the newly added client assignments (for the assignment email).
 */
export async function setProjectTeam(
  tx: any,
  params: { accountId: string; clientId: string; projectId: string; userIds: string[] }
): Promise<{ before: Set<string>; added: Array<{ clientId: string; userId: string }> }> {
  const { accountId, clientId, projectId } = params;
  const wanted = await tx.user.findMany({
    where: { accountId, isActive: true, role: "EMPLOYEE", id: { in: params.userIds } },
    select: { id: true },
  });
  const wantedIds = new Set<string>(wanted.map((u: any) => u.id));
  const existing = await tx.clientAssignment.findMany({
    where: { accountId, clientId },
    include: { projects: { select: { id: true } } },
  });
  const before = new Set<string>(existing.map((a: any) => `${a.clientId}:${a.userId}`));
  for (const a of existing) {
    wantedIds.delete(a.userId);
    if (a.allProjects) continue;
    const want = params.userIds.includes(a.userId);
    const has = a.projects.some((p: any) => p.id === projectId);
    if (want !== has) {
      await tx.clientAssignment.update({
        where: { id: a.id },
        data: { projects: want ? { connect: { id: projectId } } : { disconnect: { id: projectId } } },
      });
    }
  }
  const added = [...wantedIds].map((userId) => ({ clientId, userId }));
  for (const { userId } of added) {
    await tx.clientAssignment.create({
      data: { accountId, clientId, userId, allProjects: false, projects: { connect: { id: projectId } } },
    });
  }
  return { before, added };
}
