import { notFound } from "next/navigation";
import { getInvoiceByToken } from "@/services/invoiceService";
import { InvoiceDocument } from "@/components/documents/InvoiceDocument";

export default async function PublicInvoicePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;

  let invoice: any = null;
  try {
    invoice = await getInvoiceByToken(token);
  } catch (err) {
    notFound();
  }

  return <InvoiceDocument invoice={invoice} />;
}
