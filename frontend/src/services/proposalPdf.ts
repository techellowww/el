import { prisma } from "@/lib/prisma";
import { sanitizeHtml } from "@/lib/sanitizeHtml";
import { buildPdf, htmlToPlainText } from "@/lib/simplePdf";

/**
 * Signed proposal PDF: the exact locked version that was signed, followed by an audit page
 * (signer name, email, time, IP, document hash) as required in Section 6.
 * Returns null when the proposal does not exist in the account or is not signed.
 */
export async function generateSignedProposalPdf(where: { proposalId: string; accountId: string }) {
  const proposal = await prisma.proposal.findFirst({
    where: { id: where.proposalId, accountId: where.accountId },
    include: {
      account: { select: { name: true } },
      client: { select: { name: true, company: true } },
      signature: { include: { version: true } },
    },
  });
  if (!proposal || !proposal.signature) return null;

  const sig: any = proposal.signature;
  const version: any = sig.version;
  const contentText = version?.contentHtml
    ? htmlToPlainText(sanitizeHtml(version.contentHtml))
    : version?.contentJson || "(No content)";
  const signedAt = new Date(sig.signedAt);

  const pdf = buildPdf([
    {
      blocks: [
        { text: proposal.account?.name || "Agency", bold: true, size: 16 },
        { text: proposal.title, bold: true, size: 14, spaceBefore: 6 },
        {
          text: `Prepared for ${proposal.client?.name || "Client"}${proposal.client?.company ? ` (${proposal.client.company})` : ""}`,
          size: 10,
          spaceBefore: 2,
        },
        { text: `Version ${version?.versionNumber ?? "-"}`, size: 9, spaceBefore: 2 },
        { text: contentText, size: 10.5, spaceBefore: 14 },
      ],
    },
    {
      blocks: [
        { text: "Signature Audit Record", bold: true, size: 15 },
        { text: `Document: ${proposal.title}`, spaceBefore: 14 },
        { text: `Proposal ID: ${proposal.id}` },
        { text: `Signed version: ${version?.versionNumber ?? "-"} (${sig.versionId})` },
        { text: `Document hash (SHA-256): ${version?.contentHash || "not recorded"}` },
        { text: "Signer", bold: true, spaceBefore: 14 },
        { text: `Name: ${sig.signerName}` },
        { text: `Email: ${sig.signerEmail}` },
        { text: `Signature: ${sig.signatureData}` },
        { text: "Event", bold: true, spaceBefore: 14 },
        { text: `Signed at (UTC): ${signedAt.toISOString().replace("T", " ").replace(/\.\d+Z$/, " UTC")}` },
        { text: `IP address: ${sig.ipAddress || "not recorded"}` },
        {
          text: "The signer typed their name as an electronic signature on the secure proposal link sent to them. This page was generated from the signing record stored by the platform.",
          size: 9,
          spaceBefore: 18,
        },
      ],
    },
  ]);

  const safeTitle = proposal.title.replace(/[^\w.\- ]/g, "_").slice(0, 80) || "proposal";
  return { pdf, filename: `${safeTitle} - signed.pdf` };
}
