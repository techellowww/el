import { cleanNumber, cleanStage, cleanText, errorStatus, readJson } from "@/lib/validation";
import { NextResponse } from 'next/server';
import { requireSession } from "@/lib/api";
import { prisma } from '@/lib/prisma';
import {
  updateSubProject,
  deleteSubProject,
} from '@/services/subProjectService';

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string; subId: string }> }
) {
  const session = await requireSession(request, { admin: true });
  if (session instanceof NextResponse) return session;

  const { id: projectId, subId } = await params;

  const project = await prisma.project.findFirst({
    where: { id: projectId, accountId: session.accountId },
  });

  if (!project) {
    return NextResponse.json({ error: 'Project not found' }, { status: 404 });
  }

  try {
    const body = await readJson(request);
    const updated = await updateSubProject(subId, session.accountId, {
      name: body.name !== undefined ? cleanText(body.name, 'Task name', { required: true })! : undefined,
      description: body.description !== undefined ? cleanText(body.description, 'Description', { max: 5000 }) : undefined,
      stage: body.stage !== undefined ? cleanStage(body.stage, 'Task stage') || undefined : undefined,
      budgetHours: body.budgetHours !== undefined ? cleanNumber(body.budgetHours, 'Budget hours', { min: 0, max: 100000 }) : undefined,
    });

    if (!updated) {
      return NextResponse.json({ error: 'Task not found' }, { status: 404 });
    }

    await prisma.auditLog.create({
      data: {
        accountId: session.accountId,
        userId: session.userId,
        action: 'UPDATE',
        entityType: 'SUB_PROJECT',
        entityId: subId,
        details: JSON.stringify({
          projectId,
          subProjectName: updated.name,
          stage: updated.stage,
        }),
      },
    });

    return NextResponse.json({ subProject: updated });
  } catch (err: any) {
    const { status, error } = errorStatus(err, 'Failed to update task');
    if (status >= 500) console.error('Error updating task:', err);
    return NextResponse.json({ error }, { status });
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string; subId: string }> }
) {
  const session = await requireSession(request, { admin: true });
  if (session instanceof NextResponse) return session;

  const { id: projectId, subId } = await params;

  const project = await prisma.project.findFirst({
    where: { id: projectId, accountId: session.accountId },
  });

  if (!project) {
    return NextResponse.json({ error: 'Project not found' }, { status: 404 });
  }

  try {
    const success = await deleteSubProject(subId, session.accountId);
    if (!success) {
      return NextResponse.json({ error: 'Task not found' }, { status: 404 });
    }

    await prisma.auditLog.create({
      data: {
        accountId: session.accountId,
        userId: session.userId,
        action: 'DELETE',
        entityType: 'SUB_PROJECT',
        entityId: subId,
        details: JSON.stringify({ projectId }),
      },
    });

    return NextResponse.json({ success: true, message: 'Task deleted successfully' });
  } catch (err: any) {
    console.error('Error deleting task:', err);
    return NextResponse.json(
      { error: err?.message || 'Failed to delete task' },
      { status: 500 }
    );
  }
}
