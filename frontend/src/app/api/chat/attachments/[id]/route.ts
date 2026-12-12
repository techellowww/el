import { NextResponse } from "next/server";
import { requireSession } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { decodeStoredAttachment } from "@/services/chatShared";
import { GENERAL_TEAM_COMPANY } from "@/constants";
import { assignmentCovers } from "@/services/clientAssignments";

// GET /api/chat/attachments/:id -> download a chat attachment (staff session, same account, assigned client)
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireSession(request);
  if (session instanceof NextResponse) return session;
  const { id } = await params;

  const message = await prisma.message.findFirst({
    where: { id, accountId: session.accountId, isDeleted: false },
    select: { clientId: true, projectId: true, attachmentUrl: true, attachmentName: true, client: { select: { company: true } } },
  });
  if (!message?.attachmentUrl) return NextResponse.json({ error: "Not found" }, { status: 404 });

  if (session.role === "EMPLOYEE" && message.client?.company !== GENERAL_TEAM_COMPANY) {
    const assignment = await prisma.clientAssignment.findUnique({
      where: { clientId_userId: { clientId: message.clientId, userId: session.userId } },
      include: { projects: { select: { id: true } } },
    });
    if (!assignment || !assignmentCovers(assignment, message.projectId)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const file = decodeStoredAttachment(message.attachmentUrl);
  if (!file) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const name = (message.attachmentName || "attachment").replace(/[^\w.\- ]/g, "_");
  return new NextResponse(new Uint8Array(file.bytes), {
    headers: {
      "Content-Type": file.mimeType,
      "Content-Length": String(file.bytes.length),
      "Content-Disposition": `attachment; filename="${name}"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
