import { notFound, redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { InvoiceDocument } from "@/components/documents/InvoiceDocument";

export const dynamic = "force-dynamic";

/**
 * Staff preview of an invoice, exactly as the client sees it. Uses the staff login instead of the client link,
 * because the app stores only a hash of the client link and cannot rebuild it.
 */
export default async function InvoiceStaffPreviewPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await getSessionUser();
  if (!session) redirect("/login");
  if (session.role !== "ADMIN") notFound();
  const { id } = await params;

  const invoice = await prisma.invoice.findFirst({
    where: { id, accountId: session.accountId },
    include: {
      account: { select: { id: true, name: true, currency: true, logoUrl: true, replyToEmail: true } },
      client: { select: { id: true, name: true, company: true, email: true, phone: true } },
      project: { select: { id: true, name: true } },
      items: true,
      payments: true,
    },
  });
  if (!invoice) notFound();

  return <InvoiceDocument invoice={invoice} label="Staff preview - this is what the client sees" />;
}
