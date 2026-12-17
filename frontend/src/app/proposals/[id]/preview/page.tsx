import { notFound, redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { sanitizeHtml } from "@/lib/sanitizeHtml";

export const dynamic = "force-dynamic";

/**
 * Staff preview of a proposal (read-only). Uses the staff login instead of the client link,
 * because the app stores only a hash of the client link and cannot rebuild it.
 */
export default async function ProposalStaffPreviewPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await getSessionUser();
  if (!session) redirect("/login");
  if (session.role !== "ADMIN") notFound();
  const { id } = await params;

  const proposal = await prisma.proposal.findFirst({
    where: { id, accountId: session.accountId },
    include: {
      account: { select: { name: true, logoUrl: true } },
      client: { select: { name: true, company: true, email: true } },
      project: { select: { name: true } },
      versions: { orderBy: { versionNumber: "desc" }, take: 1 },
      signature: true,
    },
  });
  if (!proposal) notFound();

  const version: any = proposal.versions[0];
  const logo = version?.logoSnapshotUrl || proposal.account?.logoUrl;
  const sig: any = proposal.signature;

  return (
    <div className="max-w-3xl mx-auto space-y-4 py-2">
      <div className="flex items-center justify-between text-xs text-slate-600">
        <span className="font-semibold">Staff preview - read only, this is what the client sees</span>
        <span className="px-2.5 py-0.5 rounded-full border border-slate-300 bg-white font-semibold">{proposal.status}</span>
      </div>
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 sm:p-10 space-y-6">
        <div className="flex items-center gap-3 border-b border-slate-200 pb-6">
          {logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logo} alt={proposal.account?.name || "Agency"} className="max-h-12 max-w-[200px] object-contain" />
          ) : (
            <div className="w-12 h-12 rounded-xl bg-blue-600 flex items-center justify-center font-black text-white text-lg">
              {proposal.account?.name?.charAt(0) || "A"}
            </div>
          )}
          <div>
            <h1 className="text-xl font-bold text-slate-900">{proposal.title}</h1>
            <p className="text-xs text-slate-500">
              {proposal.account?.name} for {proposal.client?.name}
              {proposal.client?.company ? ` (${proposal.client.company})` : ""}
              {proposal.project ? ` - ${proposal.project.name}` : ""} - version {version?.versionNumber ?? "-"}
            </p>
          </div>
        </div>
        {version?.contentHtml ? (
          <div
            className="rich-text max-w-none text-sm leading-relaxed text-slate-800 overflow-x-auto break-words"
            dangerouslySetInnerHTML={{ __html: sanitizeHtml(version.contentHtml) }}
          />
        ) : (
          <p className="text-sm text-slate-500">No content yet.</p>
        )}
        {sig && (
          <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 space-y-1">
            <div className="font-semibold">
              Signed by {sig.signerName} ({sig.signerEmail}) on {new Date(sig.signedAt).toUTCString()}
            </div>
            <div>IP address: {sig.ipAddress || "not recorded"}</div>
            <a href={`/api/proposals/${proposal.id}/pdf`} className="inline-block mt-1 underline font-semibold">
              Download signed PDF
            </a>
          </div>
        )}
      </div>
    </div>
  );
}
