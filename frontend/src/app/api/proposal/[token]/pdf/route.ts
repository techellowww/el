import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { hashToken } from "@/lib/auth";
import { generateSignedProposalPdf } from "@/services/proposalPdf";

// GET /api/proposal/:token/pdf -> signed copy (with audit page) for the client who holds the proposal link
export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!token) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const proposal = await prisma.proposal.findFirst({
    where: { tokenHash: hashToken(token) },
    select: { id: true, accountId: true },
  });
  if (!proposal) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const result = await generateSignedProposalPdf({ proposalId: proposal.id, accountId: proposal.accountId });
  if (!result) return NextResponse.json({ error: "This proposal has not been signed yet." }, { status: 404 });

  return new NextResponse(new Uint8Array(result.pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${result.filename}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
