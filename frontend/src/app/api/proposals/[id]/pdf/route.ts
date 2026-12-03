import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import { generateSignedProposalPdf } from "@/services/proposalPdf";

// GET /api/proposals/:id/pdf -> signed proposal PDF (with audit page) for staff of the same account
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSessionUser(request);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  // Proposals are Admin only (Section 3: Employees have no proposals)
  if (session.role !== "ADMIN") return NextResponse.json({ error: "Not found" }, { status: 404 });
  const { id } = await params;

  const result = await generateSignedProposalPdf({ proposalId: id, accountId: session.accountId });
  if (!result) return NextResponse.json({ error: "Signed proposal not found" }, { status: 404 });

  return new NextResponse(new Uint8Array(result.pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${result.filename}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
