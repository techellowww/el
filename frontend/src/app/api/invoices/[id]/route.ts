import { NextResponse } from "next/server";
import { actionErrorMessage, requireSession } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { sendInvoice, updateDraftInvoice, markInvoiceAsPaid, voidInvoice, deleteInvoice } from "@/services/invoiceService";

// A send over a slow database connection must not be cut off half way
export const maxDuration = 60;

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await requireSession(request, { admin: true });
  if (session instanceof NextResponse) return session;

  const { id } = await params;
  const invoice = await prisma.invoice.findFirst({
    where: { id, accountId: session.accountId },
    include: {
      client: true,
      project: true,
      items: true,
      payments: true,
    },
  });

  if (!invoice) {
    return NextResponse.json({ error: "Invoice not found" }, { status: 404 });
  }

  return NextResponse.json({ invoice });
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await requireSession(request, { admin: true });
  if (session instanceof NextResponse) return session;

  const { id } = await params;
  const body = await request.json();
  const { action, paymentMethod, paymentNotes, voidReason } = body;

  try {
    if (action === "SEND") {
      const result = await sendInvoice(id, session.accountId, session.userId);
      return NextResponse.json(result);
    }

    if (action === "UPDATE") {
      if (!body.clientId) return NextResponse.json({ error: "Client is required" }, { status: 400 });
      const invoice = await updateDraftInvoice(
        id,
        {
          accountId: session.accountId,
          clientId: body.clientId,
          projectId: body.projectId || undefined,
          dueDate: body.dueDate || undefined,
          notes: body.notes || undefined,
          items: Array.isArray(body.items) ? body.items : [],
        },
        session.userId
      );
      return NextResponse.json({ invoice });
    }

    if (action === "PAY") {
      const result = await markInvoiceAsPaid(id, session.accountId, session.userId, {
        paymentMethod: paymentMethod || "MANUAL",
        notes: paymentNotes,
      });
      return NextResponse.json(result);
    }

    if (action === "VOID") {
      const result = await voidInvoice(id, session.accountId, session.userId, voidReason);
      return NextResponse.json({ invoice: result });
    }

    return NextResponse.json({ error: "Invalid action. Supported actions: UPDATE, SEND, PAY, VOID" }, { status: 400 });
  } catch (err: any) {
    console.error(`Invoice action [${action}] error:`, err);
    return NextResponse.json(
      { error: actionErrorMessage(err, "Failed to process invoice action") },
      { status: /not found/i.test(err?.message || "") ? 404 : 400 }
    );
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await requireSession(request, { admin: true });
  if (session instanceof NextResponse) return session;

  const { id } = await params;

  try {
    const result = await deleteInvoice(id, session.accountId, session.userId);
    return NextResponse.json(result);
  } catch (err: any) {
    console.error(`Failed to delete invoice ${id}:`, err);
    const notFound = err?.message === "Invoice not found";
    return NextResponse.json(
      { error: actionErrorMessage(err, "Failed to delete invoice") },
      { status: notFound ? 404 : 409 }
    );
  }
}


