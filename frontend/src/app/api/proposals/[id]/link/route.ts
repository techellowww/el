import { NextResponse } from "next/server";
import { requireSession } from "@/lib/api";
import { reissueClientLink } from "@/services/clientLinks";

// POST /api/proposals/:id/link -> issue a new client link (the previous link stops working). Admin only.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireSession(request, { admin: true });
  if (session instanceof NextResponse) return session;
  const { id } = await params;
  const result = await reissueClientLink({ kind: "proposal", id, accountId: session.accountId, userId: session.userId });
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
}
