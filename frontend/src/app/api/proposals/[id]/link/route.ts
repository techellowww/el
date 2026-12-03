import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import { reissueClientLink } from "@/services/clientLinks";

// POST /api/proposals/:id/link -> issue a new client link (the previous link stops working). Admin only.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSessionUser(request);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (session.role !== "ADMIN") return NextResponse.json({ error: "Forbidden: Admin only" }, { status: 403 });
  const { id } = await params;
  const result = await reissueClientLink({ kind: "proposal", id, accountId: session.accountId, userId: session.userId });
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
}
