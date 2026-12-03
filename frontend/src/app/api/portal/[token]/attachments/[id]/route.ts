import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getClientByPortalToken } from "@/lib/auth";
import { decodeStoredAttachment } from "@/services/chatShared";

// GET /api/portal/:token/attachments/:id -> download a chat attachment visible to this client
export async function GET(_request: Request, { params }: { params: Promise<{ token: string; id: string }> }) {
  const { token, id } = await params;
  let client;
  try {
    client = await getClientByPortalToken(token);
  } catch {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const message = await prisma.message.findFirst({
    where: { id, accountId: client.accountId, clientId: client.id, isInternalNote: false, isDeleted: false },
    select: { attachmentUrl: true, attachmentName: true },
  });
  const file = decodeStoredAttachment(message?.attachmentUrl);
  if (!message || !file) return NextResponse.json({ error: "Not found" }, { status: 404 });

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
