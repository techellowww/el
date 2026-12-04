import { prisma } from "@/lib/prisma";
import { generateSecureToken, hashToken } from "@/lib/auth";

/**
 * Issue a new private client link for a sent proposal or invoice.
 * The app stores only a hash of each link (Section 6), so an existing link can never be shown again:
 * staff get a fresh link instead, and the previous link stops working.
 */
export async function reissueClientLink(params: {
  kind: "proposal" | "invoice";
  id: string;
  accountId: string;
  userId: string;
}): Promise<{ url: string } | { error: string; status: number }> {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || "";
  if (params.kind === "proposal") {
    const proposal = await prisma.proposal.findFirst({
      where: { id: params.id, accountId: params.accountId },
      select: { id: true, status: true, tokenHash: true },
    });
    if (!proposal) return { error: "Proposal not found", status: 404 };
    if (!proposal.tokenHash || proposal.status === "DRAFT") {
      return { error: "Send the proposal first. A client link is created when it is sent.", status: 400 };
    }
    const rawToken = "ch_prop_" + generateSecureToken(32);
    await prisma.$transaction([
      prisma.proposal.update({ where: { id: proposal.id }, data: { tokenHash: hashToken(rawToken) } }),
      prisma.auditLog.create({
        data: {
          accountId: params.accountId,
          userId: params.userId,
          action: "LINK_REISSUED",
          entityType: "PROPOSAL",
          entityId: proposal.id,
          details: JSON.stringify({ note: "New client link issued; the previous link no longer works." }),
        },
      }),
    ]);
    return { url: `${appUrl}/proposal/${rawToken}` };
  }

  const invoice = await prisma.invoice.findFirst({
    where: { id: params.id, accountId: params.accountId },
    select: { id: true, status: true, tokenHash: true },
  });
  if (!invoice) return { error: "Invoice not found", status: 404 };
  if (!invoice.tokenHash || invoice.status === "DRAFT") {
    return { error: "Send the invoice first. A client link is created when it is sent.", status: 400 };
  }
  const rawToken = "ch_inv_" + generateSecureToken(32);
  await prisma.$transaction([
    prisma.invoice.update({ where: { id: invoice.id }, data: { tokenHash: hashToken(rawToken) } }),
    prisma.auditLog.create({
      data: {
        accountId: params.accountId,
        userId: params.userId,
        action: "LINK_REISSUED",
        entityType: "INVOICE",
        entityId: invoice.id,
        details: JSON.stringify({ note: "New client link issued; the previous link no longer works." }),
      },
    }),
  ]);
  return { url: `${appUrl}/invoice/${rawToken}` };
}
