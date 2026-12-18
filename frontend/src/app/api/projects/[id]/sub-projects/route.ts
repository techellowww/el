import { cleanNumber, cleanStage, cleanText, errorStatus, readJson } from "@/lib/validation";
import { NextResponse } from 'next/server';
import { requireSession } from "@/lib/api";
import { requireProjectAccess } from '@/lib/auth/access';
import { prisma } from '@/lib/prisma';
import {
  getSubProjectsByProject,
  createSubProject,
} from '@/services/subProjectService';

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await requireSession(request);
  if (session instanceof NextResponse) return session;

  const { id: projectId } = await params;

  const project = await prisma.project.findFirst({
    where: { id: projectId, accountId: session.accountId },
  });

  if (!project) {
    return NextResponse.json({ error: 'Project not found' }, { status: 404 });
  }

  try {
    await requireProjectAccess(session, project);
  } catch {
    // Same as an unknown project: an employee is not told that another client's project exists (guide section 3)
    return NextResponse.json({ error: 'Project not found' }, { status: 404 });
  }

  const subProjects = await getSubProjectsByProject(projectId);
  return NextResponse.json({ subProjects });
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await requireSession(request, { admin: true });
  if (session instanceof NextResponse) return session;

  const { id: projectId } = await params;

  const project = await prisma.project.findFirst({
    where: { id: projectId, accountId: session.accountId },
  });

  if (!project) {
    return NextResponse.json({ error: 'Project not found' }, { status: 404 });
  }

  try {
    const body = await readJson(request);
    const name = cleanText(body.name, 'Task name', { required: true })!;
    const description = cleanText(body.description, 'Description', { max: 5000 });
    const stage = cleanStage(body.stage, 'Task stage');
    const budgetHours = cleanNumber(body.budgetHours, 'Budget hours', { min: 0, max: 100000 });

    const created = await createSubProject({
      projectId,
      accountId: session.accountId,
      name,
      description,
      stage: stage || 'IN_PROGRESS',
      budgetHours,
    });

    await prisma.auditLog.create({
      data: {
        accountId: session.accountId,
        userId: session.userId,
        action: 'CREATE',
        entityType: 'SUB_PROJECT',
        entityId: created.id,
        details: JSON.stringify({
          projectId,
          projectName: project.name,
          subProjectName: created.name,
          stage: created.stage,
        }),
      },
    });

    return NextResponse.json({ subProject: created }, { status: 201 });
  } catch (err: any) {
    const { status, error } = errorStatus(err, 'Failed to create task');
    if (status >= 500) console.error('Error creating task:', err);
    return NextResponse.json({ error }, { status });
  }
}
