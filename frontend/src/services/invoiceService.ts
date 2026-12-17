import { prisma } from "@/lib/prisma";
import { isPastDay } from "./pastDates";
import { generateSecureToken, hashToken } from "@/lib/auth";
import { queueNotification, transactionThenEmails } from "./notificationService";
import { assertOwnedRecords } from "./ownership";

export interface InvoiceItemInput {
  description: string;
  quantity?: number;
  unitPriceCents: number;
  timeEntryId?: string;
}

export interface CreateInvoiceParams {
  accountId: string;
  clientId: string;
  projectId?: string;
  dueDate?: string | Date;
  notes?: string;
  items: InvoiceItemInput[];
}

// Integer columns hold at most 2,147,483,647 cents
const MAX_AMOUNT_CENTS = 2_000_000_000;
const MAX_QUANTITY = 100_000;

/** Time already on another invoice (sent, paid or locked) cannot be billed again. */
async function assertTimeNotBilled(accountId: string, timeEntryIds: string[], db: any = prisma, exceptInvoiceId?: string) {
  if (timeEntryIds.length === 0) return;
  const billed = await db.timeEntry.findFirst({
    where: {
      id: { in: timeEntryIds },
      accountId,
      OR: [{ isLocked: true }, { invoiceId: { not: null } }],
      ...(exceptInvoiceId ? { NOT: { invoiceId: exceptInvoiceId } } : {}),
    },
    select: { id: true },
  });
  if (billed) throw new Error("Some of this time is already on another invoice.");
}

/** Checks the lines of a draft and works out the amounts. Throws a message naming the line that is wrong. */
function prepareItems(accountId: string, items: InvoiceItemInput[]) {
  if (!items || items.length === 0) {
    throw new Error("An invoice must contain at least one line item.");
  }
  // Check every line before anything is saved: amounts are whole cents, never negative, and small enough
  // for the database's integer columns.
  let subtotalCents = 0;
  const preparedItems = items.map((item, i) => {
    const line = `Line ${i + 1}`;
    if (typeof item?.description !== "string" || !item.description.trim()) {
      throw new Error(`${line}: a description is required.`);
    }
    const price = item.unitPriceCents;
    if (typeof price !== "number" || !Number.isInteger(price) || price < 0) {
      throw new Error(`${line}: the price must be zero or more, in whole cents.`);
    }
    const qty = item.quantity === undefined || item.quantity === null ? 1 : item.quantity;
    if (typeof qty !== "number" || !Number.isFinite(qty) || qty <= 0 || qty > MAX_QUANTITY) {
      throw new Error(`${line}: the quantity must be more than 0 and at most ${MAX_QUANTITY}.`);
    }
    const totalCents = Math.round(qty * price);
    subtotalCents += totalCents;
    if (totalCents > MAX_AMOUNT_CENTS || subtotalCents > MAX_AMOUNT_CENTS) {
      throw new Error(`${line}: the amount is too large.`);
    }
    return {
      accountId,
      description: item.description.trim(),
      quantity: qty,
      unitPriceCents: price,
      totalCents,
      timeEntryId: item.timeEntryId || null,
    };
  });
  const timeEntryIds = preparedItems.map((i) => i.timeEntryId).filter(Boolean) as string[];
  return { preparedItems, subtotalCents, timeEntryIds };
}

/**
 * Creates a DRAFT invoice. Does not assign an invoice number yet.
 * Per Section 6: "Invoice numbers are given when the invoice is sent, in order, with no gaps."
 */
export async function createDraftInvoice(params: CreateInvoiceParams) {
  const dueDate = params.dueDate ? new Date(params.dueDate) : null;
  if (dueDate && isNaN(dueDate.getTime())) throw new Error("The due date is not a valid date.");
  if (params.dueDate && (await isPastDay(params.accountId, params.dueDate))) throw new Error("The due date cannot be in the past.");

  const { preparedItems, subtotalCents, timeEntryIds } = prepareItems(params.accountId, params.items);
  await assertOwnedRecords({
    accountId: params.accountId,
    clientId: params.clientId,
    projectId: params.projectId,
    timeEntryIds,
  });
  await assertTimeNotBilled(params.accountId, timeEntryIds);

  const totalCents = subtotalCents; // Tax can be 0 or calculated

  const invoice = await prisma.invoice.create({
    data: {
      accountId: params.accountId,
      clientId: params.clientId,
      projectId: params.projectId || null,
      status: "DRAFT",
      currency: "USD",
      subtotalCents,
      taxCents: 0,
      totalCents,
      dueDate,
      notes: params.notes?.trim() || null,
      items: {
        create: preparedItems,
      },
    },
    include: {
      client: true,
      project: true,
      items: true,
    },
  });

  return invoice;
}

/** Invoice numbers, sends and draft edits of one account run one after the other (held until the transaction ends). */
const lockAccountInvoices = (tx: any, accountId: string) =>
  tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"invoice-number:" + accountId}))`;

/** Replaces the contents of a DRAFT invoice. A sent invoice never changes: void it and create a new one. */
export async function updateDraftInvoice(invoiceId: string, params: CreateInvoiceParams, userId?: string) {
  const { accountId } = params;
  const existing = await prisma.invoice.findFirst({ where: { id: invoiceId, accountId }, select: { dueDate: true } });
  if (!existing) throw new Error("Invoice not found");

  const dueDate = params.dueDate ? new Date(params.dueDate) : null;
  if (dueDate && isNaN(dueDate.getTime())) throw new Error("The due date is not a valid date.");
  if (params.dueDate && (await isPastDay(accountId, params.dueDate, existing.dueDate ?? undefined))) {
    throw new Error("The due date cannot be in the past.");
  }
  const { preparedItems, subtotalCents, timeEntryIds } = prepareItems(accountId, params.items);
  await assertOwnedRecords({ accountId, clientId: params.clientId, projectId: params.projectId, timeEntryIds });

  await prisma.$transaction(async (tx: any) => {
    await lockAccountInvoices(tx, accountId);
    await assertTimeNotBilled(accountId, timeEntryIds, tx, invoiceId);
    const changed = await tx.invoice.updateMany({
      where: { id: invoiceId, accountId, status: "DRAFT" },
      data: {
        clientId: params.clientId,
        projectId: params.projectId || null,
        subtotalCents,
        totalCents: subtotalCents,
        dueDate,
        notes: params.notes?.trim() || null,
      },
    });
    if (changed.count !== 1) throw new Error("Only draft invoices can be edited.");
    await tx.invoiceItem.deleteMany({ where: { invoiceId } });
    await tx.invoiceItem.createMany({ data: preparedItems.map((item) => ({ ...item, invoiceId })) });
    await tx.auditLog.create({
      data: {
        accountId,
        userId: userId || null,
        action: "UPDATE",
        entityType: "INVOICE",
        entityId: invoiceId,
        details: JSON.stringify({ totalCents: subtotalCents, lines: preparedItems.length }),
      },
    });
  });

  return prisma.invoice.findFirst({
    where: { id: invoiceId, accountId },
    include: { client: true, project: true, items: true },
  });
}

/**
 * Sends an invoice to the client:
 * - Assigns sequential gapless invoice number for the account
 * - Generates random private token & stores only SHA-256 hash
 * - Locks associated time entries
 * - Snapshots current agency logo
 * - Queues INVOICE_SENT email notification
 * - Writes to audit log
 */
export async function sendInvoice(invoiceId: string, accountId: string, userId?: string) {
  // Only what must succeed or fail together runs inside the transaction: every query there is a round trip
  // to the database while this account's other sends wait.
  const invoice = await prisma.invoice.findFirst({
    where: { id: invoiceId, accountId },
    include: { client: true, account: true },
  });
  if (!invoice) throw new Error("Invoice not found");

  // Random private token; only its hash is stored
  const rawToken = "ch_inv_" + generateSecureToken(32);

  const invoiceNumberDisplay: string = await prisma.$transaction(async (tx: any) => {
    await lockAccountInvoices(tx, accountId);

    // Read again under the lock, so two sends of one invoice cannot take two numbers
    const current = await tx.invoice.findFirst({
      where: { id: invoiceId, accountId },
      select: { status: true, invoiceNumber: true, totalCents: true, items: { select: { timeEntryId: true } } },
    });
    if (!current) throw new Error("Invoice not found");
    if (current.status === "PAID" || current.status === "VOID") {
      throw new Error(`Cannot send an invoice with status ${current.status}`);
    }

    // Sequential number without gaps, given once
    let invoiceNumber = current.invoiceNumber;
    if (!invoiceNumber) {
      const highest = await tx.invoice.findFirst({
        where: { accountId, invoiceNumber: { not: null } },
        orderBy: { invoiceNumber: "desc" },
        select: { invoiceNumber: true },
      });
      invoiceNumber = (highest?.invoiceNumber || 1000) + 1;
    }
    const display = `INV-${String(invoiceNumber).padStart(4, "0")}`;

    // Another draft may hold the same time; whichever is sent first bills it
    const timeEntryIds = current.items.map((i: any) => i.timeEntryId).filter(Boolean) as string[];
    if (timeEntryIds.length > 0) {
      await assertTimeNotBilled(accountId, timeEntryIds, tx, invoiceId);
      await tx.timeEntry.updateMany({
        where: { id: { in: timeEntryIds }, accountId },
        data: { isLocked: true, invoiceId },
      });
    }

    await tx.invoice.update({
      where: { id: invoiceId },
      data: {
        invoiceNumber,
        invoiceNumberDisplay: display,
        status: "SENT",
        sentAt: new Date(),
        tokenHash: hashToken(rawToken),
        logoSnapshotUrl: invoice.account.logoUrl || null,
      },
      select: { id: true },
    });

    await tx.auditLog.create({
      data: {
        accountId,
        userId: userId || null,
        action: "SEND",
        entityType: "INVOICE",
        entityId: invoiceId,
        details: JSON.stringify({
          invoiceNumber: display,
          client: invoice.client.name,
          totalCents: current.totalCents,
        }),
      },
    });
    return display;
  });

  // Queued only after the send is saved, so a failed send never emails the client.
  // The button carries the link only (no prices or details in the body, per Section 8).
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
  await queueNotification({
    accountId,
    type: "INVOICE_SENT",
    recipientEmail: invoice.client.email,
    subject: `New Invoice from ${invoice.account.name}: ${invoiceNumberDisplay}`,
    metadata: {
      heading: `New Invoice: ${invoiceNumberDisplay}`,
      message: `${invoice.account.name} has prepared an invoice for your recent deliverables. Please view your invoice via the secure link below.`,
      lines: [
        `Hello ${invoice.client.name},`,
        `A new invoice (${invoiceNumberDisplay}) has been issued for your account by ${invoice.account.name}.`,
        `Please use the secure button below to inspect your invoice line items and view payment instructions.`,
      ],
      buttonText: "View Your Invoice",
      buttonUrl: `${appUrl}/invoice/${rawToken}`,
    },
  });

  const updated = await prisma.invoice.findFirst({
    where: { id: invoiceId, accountId },
    include: { client: true, project: true, items: true },
  });
  return { invoice: updated, rawToken, invoiceUrl: `/invoice/${rawToken}` };
}

/**
 * Marks an invoice as PAID:
 * - Records Payment in payments table
 * - Queues PAYMENT_RECEIVED email to client and admin
 * - Writes to audit log
 */
export async function markInvoiceAsPaid(
  invoiceId: string,
  accountId: string,
  userId?: string,
  options?: { paymentMethod?: string; notes?: string }
) {
  return transactionThenEmails(async (tx, queueEmail) => {
    const invoice = await tx.invoice.findFirst({
      where: { id: invoiceId, accountId },
      include: {
        client: true,
        account: true,
      },
    });

    if (!invoice) throw new Error("Invoice not found");
    if (invoice.status === "PAID") throw new Error("Invoice is already marked as paid");
    if (invoice.status === "VOID") throw new Error("Cannot pay a voided invoice");
    if (invoice.status !== "SENT") throw new Error("Send the invoice before marking it paid");

    // Claim the SENT -> PAID change atomically: of several clicks at the same moment only one gets it,
    // so exactly one payment is recorded
    const claimed = await tx.invoice.updateMany({
      where: { id: invoice.id, accountId, status: "SENT" },
      data: { status: "PAID", paidAt: new Date() },
    });
    if (claimed.count !== 1) throw new Error("Invoice is already marked as paid");

    const payment = await tx.payment.create({
      data: {
        accountId,
        invoiceId: invoice.id,
        amountCents: invoice.totalCents,
        currency: invoice.currency,
        paymentMethod: options?.paymentMethod || "MANUAL",
        notes: options?.notes || "Marked as paid by agency owner",
        paidAt: new Date(),
      },
    });

    const updated = await tx.invoice.update({
      where: { id: invoice.id },
      data: {
        status: "PAID",
        paidAt: new Date(),
      },
      include: {
        client: true,
        project: true,
        items: true,
        payments: true,
      },
    });

    // Write audit log
    await tx.auditLog.create({
      data: {
        accountId,
        userId: userId || null,
        action: "PAYMENT",
        entityType: "INVOICE",
        entityId: invoice.id,
        details: JSON.stringify({
          amountCents: invoice.totalCents,
          method: options?.paymentMethod || "MANUAL",
          invoiceNumber: invoice.invoiceNumberDisplay,
        }),
      },
    });

    // Queue Payment Received emails to both Client and Admin
    const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
    const portalUrl = invoice.client.portalTokenHash
      ? `${appUrl}/portal/${invoice.client.portalTokenHash}`
      : `${appUrl}/clients`;

    // To Client
    queueEmail({
      accountId,
      type: "PAYMENT_RECEIVED",
      recipientEmail: invoice.client.email,
      subject: `Payment Confirmed: ${invoice.invoiceNumberDisplay || "Invoice"}`,
      metadata: {
        heading: "Payment Receipt Confirmed",
        lines: [
          `Hello ${invoice.client.name},`,
          `We have successfully recorded your payment for invoice ${invoice.invoiceNumberDisplay || ""}. Thank you for your business!`,
          `You can view your current projects and deliverables in your client portal.`,
        ],
        buttonText: "Open Client Hub",
        buttonUrl: portalUrl,
      },
    });

    // To Admin
    const adminUser = await tx.user.findFirst({
      where: { accountId, role: "ADMIN" },
      select: { email: true },
    });
    if (adminUser?.email) {
      queueEmail({
        accountId,
        type: "PAYMENT_RECEIVED",
        recipientEmail: adminUser.email,
        subject: `Payment Recorded: ${invoice.invoiceNumberDisplay} (${invoice.client.name})`,
        metadata: {
          heading: "Invoice Paid",
          lines: [
            `Payment was recorded for invoice ${invoice.invoiceNumberDisplay} from ${invoice.client.name}.`,
            `Status updated to PAID in system records.`,
          ],
          buttonText: "View Invoices",
          buttonUrl: `${appUrl}/invoices`,
        },
      });
    }

    return { invoice: updated, payment };
  });
}

/**
 * Voids an invoice:
 * - Sets status = VOID
 * - Unlocks associated time entries so they can be re-billed (Section 6)
 * - Writes to audit log
 */
export async function voidInvoice(
  invoiceId: string,
  accountId: string,
  userId?: string,
  reason?: string
) {
  return prisma.$transaction(async (tx: any) => {
    const invoice = await tx.invoice.findFirst({
      where: { id: invoiceId, accountId },
      include: { items: true },
    });

    if (!invoice) throw new Error("Invoice not found");
    if (invoice.status === "PAID") throw new Error("Cannot void an invoice that is already paid");

    // Unlock any locked time entries
    const linkedTimeEntryIds = invoice.items
      .map((i: any) => i.timeEntryId)
      .filter(Boolean) as string[];

    if (linkedTimeEntryIds.length > 0) {
      await tx.timeEntry.updateMany({
        where: { id: { in: linkedTimeEntryIds }, accountId },
        data: {
          isLocked: false,
          invoiceId: null,
        },
      });
    }

    const updated = await tx.invoice.update({
      where: { id: invoice.id },
      data: {
        status: "VOID",
        voidedAt: new Date(),
        notes: reason ? `${invoice.notes || ""}\n[Voided]: ${reason}`.trim() : invoice.notes,
      },
      include: {
        client: true,
        project: true,
        items: true,
      },
    });

    // Write audit log
    await tx.auditLog.create({
      data: {
        accountId,
        userId: userId || null,
        action: "VOID",
        entityType: "INVOICE",
        entityId: invoice.id,
        details: JSON.stringify({
          invoiceNumber: invoice.invoiceNumberDisplay,
          reason: reason || "Voided by admin",
        }),
      },
    });

    return updated;
  });
}

/**
 * Public client access via long random token hash
 */
export async function getInvoiceByToken(rawToken: string) {
  if (!rawToken || typeof rawToken !== "string") {
    throw new Error("Invalid invoice token");
  }

  const tokenHash = hashToken(rawToken);

  const invoice = await prisma.invoice.findFirst({
    where: { tokenHash },
    include: {
      account: {
        select: {
          id: true,
          name: true,
          currency: true,
          logoUrl: true,
          replyToEmail: true,
        },
      },
      client: {
        select: {
          id: true,
          name: true,
          company: true,
          email: true,
          phone: true,
        },
      },
      project: {
        select: {
          id: true,
          name: true,
        },
      },
      items: true,
      payments: true,
    },
  });

  if (!invoice) {
    throw new Error("Invoice not found or link has expired");
  }

  return invoice;
}

/**
 * Deletes an invoice:
 * - Admin only
 * - Unlocks associated time entries (setting isLocked: false, invoiceId: null) so billable hours are safely restored (Section 5 & 6)
 * - Deletes invoice line items and payments
 * - Writes to audit log
 */
export async function deleteInvoice(
  invoiceId: string,
  accountId: string,
  userId?: string
) {
  return prisma.$transaction(async (tx: any) => {
    const invoice = await tx.invoice.findFirst({
      where: { id: invoiceId, accountId },
      include: {
        items: true,
        client: true,
      },
    });

    if (!invoice) {
      throw new Error("Invoice not found");
    }
    // Sent, paid and void invoices are financial records with a number the client already has;
    // deleting one would leave a gap or let the next invoice reuse its number. Void it instead.
    if (invoice.status !== "DRAFT") {
      throw new Error("Only draft invoices can be deleted. Void a sent invoice instead, so invoice numbers stay in order.");
    }

    // Unlock associated time entries so billable hours return to unbilled state
    const linkedTimeEntryIds = invoice.items
      .map((i: any) => i.timeEntryId)
      .filter(Boolean) as string[];

    await tx.timeEntry.updateMany({
      where: {
        accountId,
        OR: [
          { invoiceId: invoice.id },
          ...(linkedTimeEntryIds.length > 0 ? [{ id: { in: linkedTimeEntryIds } }] : []),
        ],
      },
      data: {
        isLocked: false,
        invoiceId: null,
      },
    });

    // Delete items
    await tx.invoiceItem.deleteMany({
      where: { invoiceId: invoice.id },
    });

    // Delete payments
    await tx.payment.deleteMany({
      where: { invoiceId: invoice.id },
    });

    // Write audit log
    await tx.auditLog.create({
      data: {
        accountId,
        userId: userId || null,
        action: "DELETE",
        entityType: "INVOICE",
        entityId: invoice.id,
        details: JSON.stringify({
          invoiceNumber: invoice.invoiceNumberDisplay || "DRAFT",
          totalCents: invoice.totalCents,
          status: invoice.status,
          client: invoice.client?.name,
        }),
      },
    });

    // Delete invoice
    await tx.invoice.delete({
      where: { id: invoice.id },
    });

    return {
      success: true,
      id: invoice.id,
      invoiceNumber: invoice.invoiceNumberDisplay || "DRAFT",
    };
  });
}

/**
 * Bulk deletes invoices:
 * - Admin only
 * - Unlocks associated time entries for all deleted invoices
 * - Deletes line items, payments, and invoices
 * - Writes audit logs
 */
export async function deleteInvoices(
  invoiceIds: string[],
  accountId: string,
  userId?: string
) {
  return prisma.$transaction(async (tx: any) => {
    const matched = await tx.invoice.findMany({
      where: { id: { in: invoiceIds }, accountId },
      include: { items: true, client: true },
    });
    // Only drafts are deleted; sent, paid and void invoices are kept (see deleteInvoice)
    const invoices = matched.filter((inv: any) => inv.status === "DRAFT");
    const skipped = matched.length - invoices.length;

    if (invoices.length === 0) {
      return { success: true, count: 0, skipped };
    }

    const foundIds = invoices.map((inv: any) => inv.id);

    // Collect time entry IDs to unlock
    const allTimeEntryIds: string[] = [];
    for (const inv of invoices) {
      for (const item of inv.items) {
        if (item.timeEntryId) {
          allTimeEntryIds.push(item.timeEntryId);
        }
      }
    }

    await tx.timeEntry.updateMany({
      where: {
        accountId,
        OR: [
          { invoiceId: { in: foundIds } },
          ...(allTimeEntryIds.length > 0 ? [{ id: { in: allTimeEntryIds } }] : []),
        ],
      },
      data: {
        isLocked: false,
        invoiceId: null,
      },
    });

    // Delete line items
    await tx.invoiceItem.deleteMany({
      where: { invoiceId: { in: foundIds } },
    });

    // Delete payments
    await tx.payment.deleteMany({
      where: { invoiceId: { in: foundIds } },
    });

    // Create audit log entries
    for (const inv of invoices) {
      await tx.auditLog.create({
        data: {
          accountId,
          userId: userId || null,
          action: "DELETE",
          entityType: "INVOICE",
          entityId: inv.id,
          details: JSON.stringify({
            invoiceNumber: inv.invoiceNumberDisplay || "DRAFT",
            totalCents: inv.totalCents,
            status: inv.status,
            client: inv.client?.name,
            bulk: true,
          }),
        },
      });
    }

    // Delete invoices
    await tx.invoice.deleteMany({
      where: { id: { in: foundIds } },
    });

    return { success: true, count: foundIds.length, skipped };
  });
}



