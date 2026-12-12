import { assignmentCovers } from "./clientAssignments";
import { prisma } from "@/lib/prisma";
import { queueNotification, processNotificationQueue } from "./notificationService";
import { cleanupOldScreenshotsForAllAccounts } from "./screenshotCleanup";
import { EXCLUDE_GENERAL_TEAM } from "@/constants";

const DAY_MS = 24 * 60 * 60 * 1000;
const SCREENSHOT_CLEANUP_INTERVAL_MS = 60 * 60 * 1000;
let lastScreenshotCleanupAt = 0;
const INVOICE_PRE_DUE_MS = 2 * DAY_MS;
const INVOICE_OVERDUE_GRACE_MS = 3 * DAY_MS;
const INVOICE_OVERDUE_INTERVAL_MS = 7 * DAY_MS;
const INVOICE_MAX_OVERDUE_REMINDERS = 3;

export async function runClientHubBackgroundJobs() {
  const results = {
    expiredProposals: 0,
    proposalReminders: 0,
    invoiceReminders: 0,
    retainerWarnings: 0,
    unreadChatEmails: 0,
    screenshotsDeleted: 0,
    queueResult: null as any,
  };

  const now = new Date();

  // 1. Expire proposals that pass their date (Section 10)
  try {
    const expired = await prisma.proposal.updateMany({
      where: {
        status: "SENT",
        expiresAt: { lte: now },
      },
      data: {
        status: "EXPIRED",
      },
    });
    results.expiredProposals = expired.count;
  } catch (err: any) {
    console.error("[Job: expirePastProposals error]:", err.message);
  }

  // 2. Proposal Reminders: 3 days and 7 days after sending, while not signed (Section 8).
  //    Only SENT proposals are considered, so reminders stop as soon as it is signed, declined or expired.
  try {
    const threeDaysAgo = new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000);
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

    const pendingProposals = await prisma.proposal.findMany({
      where: {
        status: "SENT",
        sentAt: { lte: threeDaysAgo },
      },
      include: {
        client: true,
        account: true,
      },
    });

    for (const prop of pendingProposals) {
      if (!prop.client?.email || !prop.sentAt) continue;
      // Reminders already sent for this proposal since it was (last) sent
      const sentReminders = await prisma.notification.count({
        where: {
          accountId: prop.accountId,
          type: "PROPOSAL_REMINDER",
          metadata: { contains: `"proposalId":"${prop.id}"` },
          createdAt: { gte: prop.sentAt },
        },
      });
      const due = sentReminders === 0 || (sentReminders === 1 && prop.sentAt <= sevenDaysAgo);
      if (!due) continue;

      await queueNotification({
        accountId: prop.accountId,
        type: "PROPOSAL_REMINDER",
        recipientEmail: prop.client.email,
        subject: `Reminder: Proposal awaiting your review - ${prop.title}`,
        metadata: {
          proposalId: prop.id,
          heading: `Reminder: ${prop.title}`,
          lines: [
            `Hello ${prop.client.name},`,
            `This is a friendly reminder that a proposal from ${prop.account.name} is awaiting your review.`,
            "Please open it with the private link in the original proposal email to sign or decline.",
          ],
        },
      });
      results.proposalReminders++;
    }
  } catch (err: any) {
    console.error("[Job: proposalReminders error]:", err.message);
  }

  // 3. Invoice reminders before and after the due date (Section 8)
  try {
    results.invoiceReminders = await queueInvoiceReminders(now);
  } catch (err: any) {
    console.error("[Job: invoiceReminders error]:", err.message);
  }

  // 4. Retainer warnings at 80% and 100% (Sections 8 & 10)
  try {
    results.retainerWarnings = await queueRetainerWarnings();
  } catch (err: any) {
    console.error("[Job: retainerWarnings error]:", err.message);
  }

  // 5. Unread client chat: email the assigned staff (and admins) when a client message is still unread after 10 minutes
  try {
    results.unreadChatEmails = await queueUnreadClientChatEmails(now);
  } catch (err: any) {
    console.error("[Job: unreadChatEmails error]:", err.message);
  }

  // 6. Screenshot retention cleanup, per account (at most once an hour)
  if (now.getTime() - lastScreenshotCleanupAt >= SCREENSHOT_CLEANUP_INTERVAL_MS) {
    lastScreenshotCleanupAt = now.getTime();
    try {
      results.screenshotsDeleted = await cleanupOldScreenshotsForAllAccounts();
    } catch (err: any) {
      console.error("[Job: screenshotCleanup error]:", err.message);
    }
  }

  // 7. Process queued notifications and retry failed emails
  try {
    results.queueResult = await processNotificationQueue();
  } catch (err: any) {
    console.error("[Job: processNotificationQueue error]:", err.message);
  }

  return results;
}


// 3. Invoice Reminders: before the due date and after it, while unpaid (Section 8).
//    Only SENT invoices are considered, so reminders stop as soon as it is paid or voided.
//    Schedule: one reminder 2 days before the due date, then up to 3 overdue reminders a week apart,
//    the first 3 days after the due date. An "Upon receipt" invoice (no due date) is due the day it is sent.
export async function queueInvoiceReminders(now: Date, accountId?: string): Promise<number> {
  let queued = 0;
  const unpaidInvoices = await prisma.invoice.findMany({
    where: { status: "SENT", ...(accountId ? { accountId } : {}) },
    include: { client: true, account: true },
  });

  for (const inv of unpaidInvoices) {
    if (!inv.client?.email || !inv.sentAt) continue;
    const due = inv.dueDate ? new Date(inv.dueDate) : new Date(inv.sentAt);
    const msToDue = due.getTime() - now.getTime();
    if (msToDue > INVOICE_PRE_DUE_MS) continue;

    const previous = await prisma.notification.findMany({
      where: {
        accountId: inv.accountId,
        type: "INVOICE_REMINDER",
        metadata: { contains: `"invoiceId":"${inv.id}"` },
        createdAt: { gte: inv.sentAt },
      },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true },
    });

    const isOverdue = msToDue < 0;
    if (!isOverdue) {
      if (previous.length > 0) continue; // the single "due soon" reminder was already sent
    } else {
      if (-msToDue < INVOICE_OVERDUE_GRACE_MS) continue;
      // Only overdue reminders count here; the earlier "due soon" one does not delay the first overdue reminder
      const overdueSent = previous.filter((n: any) => n.createdAt > due);
      if (overdueSent.length >= INVOICE_MAX_OVERDUE_REMINDERS) continue;
      if (overdueSent[0] && now.getTime() - overdueSent[0].createdAt.getTime() < INVOICE_OVERDUE_INTERVAL_MS) continue;
    }

    const record = await queueNotification({
      accountId: inv.accountId,
      type: "INVOICE_REMINDER",
      recipientEmail: inv.client.email,
      subject: `${isOverdue ? "Overdue" : "Upcoming"} Invoice Reminder: ${inv.invoiceNumberDisplay || "Invoice"}`,
      metadata: {
        invoiceId: inv.id,
        stage: isOverdue ? "OVERDUE" : "DUE_SOON",
        heading: isOverdue ? "Invoice Payment Overdue" : "Invoice Due Soon",
        lines: [
          `Hello ${inv.client.name},`,
          `This is a reminder regarding invoice ${inv.invoiceNumberDisplay || ""} from ${inv.account.name}.`,
          isOverdue ? "This invoice is past its due date." : "This invoice is due soon.",
          "Please open it with the private link in the original invoice email.",
        ],
      },
    });
    if (record) queued++;
  }
  return queued;
}

// 4. Retainer Warning: Warn owner when project hours reach 80% and 100% (Section 8 & 10).
//    Each threshold is emailed once per project; it is not repeated while the project stays above it.
export async function queueRetainerWarnings(accountId?: string): Promise<number> {
  let queued = 0;
  const activeProjects = await prisma.project.findMany({
    where: {
      budgetHours: { gt: 0 },
      isActive: true,
      client: { isActive: true },
      ...(accountId ? { accountId } : {}),
    },
    include: {
      client: true,
      account: true,
      timeEntries: { select: { durationSeconds: true } },
    },
  });

  for (const proj of activeProjects) {
    if (!proj.budgetHours) continue;
    const totalHours =
      proj.timeEntries.reduce((sum: number, e: any) => sum + (e.durationSeconds || 0), 0) / 3600;

    const pct = (totalHours / proj.budgetHours) * 100;
    if (pct >= 80) {
      const threshold = pct >= 100 ? "100%" : "80%";
      const alreadyWarned = await prisma.notification.findFirst({
        where: {
          accountId: proj.accountId,
          type: `RETAINER_WARNING_${threshold}_${proj.id}`,
        },
      });

      if (!alreadyWarned) {
        const adminUser = await prisma.user.findFirst({
          where: { accountId: proj.accountId, role: "ADMIN" },
          select: { email: true },
        });

        if (adminUser?.email) {
          const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
          const record = await queueNotification({
            accountId: proj.accountId,
            type: `RETAINER_WARNING_${threshold}_${proj.id}`,
            recipientEmail: adminUser.email,
            subject: `Retainer Warning: ${proj.name} reached ${threshold} of budget`,
            metadata: {
              heading: `Retainer Alert: ${proj.name} (${threshold})`,
              lines: [
                `Attention Agency Owner: Project "${proj.name}" for client "${proj.client.name}" has utilized ${totalHours.toFixed(1)} of ${proj.budgetHours} allocated budget hours (${Math.round(pct)}%).`,
                pct >= 100
                  ? "The allocated retainer budget has been fully consumed. Further hours will exceed the agreed scope."
                  : "The retainer is approaching capacity. Consider reviewing deliverables with the client.",
              ],
              buttonText: "Review Project Hours",
              buttonUrl: `${appUrl}/projects`,
            },
          });
          if (record) queued++;
        }
      }
    }
  }
  return queued;
}

const UNREAD_CHAT_DELAY_MS = 10 * 60 * 1000;
const UNREAD_CHAT_LOOKBACK_MS = 24 * 60 * 60 * 1000;

async function queueUnreadClientChatEmails(now: Date): Promise<number> {
  // Client chats only: the internal "General Team" channel and internal notes are never emailed (Section 9)
  const pending = await prisma.message.findMany({
    where: {
      isInternalNote: false,
      isDeleted: false,
      client: EXCLUDE_GENERAL_TEAM,
      createdAt: { lte: new Date(now.getTime() - UNREAD_CHAT_DELAY_MS), gte: new Date(now.getTime() - UNREAD_CHAT_LOOKBACK_MS) },
    },
    orderBy: { createdAt: "asc" },
    select: { id: true, accountId: true, clientId: true, projectId: true, createdAt: true, senderType: true, senderUserId: true },
  });
  if (pending.length === 0) return 0;

  const byClient = new Map<string, typeof pending>();
  for (const m of pending) {
    const list = byClient.get(m.clientId) || [];
    list.push(m);
    byClient.set(m.clientId, list);
  }

  const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
  let queued = 0;
  for (const [clientId, messages] of byClient) {
    const accountId = messages[0].accountId;
    const client = await prisma.client.findFirst({
      where: { id: clientId, accountId },
      select: { name: true, email: true, assignments: { select: { userId: true, allProjects: true, projects: { select: { id: true } } } } },
    });
    if (!client) continue;
    const type = `CHAT_UNREAD_${clientId}`;

    // Staff (assigned employees and admins): messages from the client or from a teammate, unread after 10 minutes
    const staff = await prisma.user.findMany({
      where: {
        accountId,
        isActive: true,
        OR: [{ role: "ADMIN" }, { id: { in: client.assignments.map((a: any) => a.userId) } }],
      },
      select: { id: true, name: true, email: true, role: true },
    });
    const reads = await prisma.messageRead.findMany({
      where: { clientId, userId: { in: staff.map((u: any) => u.id) } },
      select: { userId: true, lastReadAt: true },
    });
    const readAt = new Map(reads.map((r: any) => [r.userId, r.lastReadAt as Date]));

    for (const member of staff) {
      if (!member.email) continue;
      const lastRead = readAt.get(member.id);
      // An employee is only told about chats of their own projects
      const assignment = client.assignments.find((a: any) => a.userId === member.id);
      const firstUnread = messages.find(
        (m: any) =>
          m.senderUserId !== member.id &&
          (!lastRead || m.createdAt > lastRead) &&
          (member.role === "ADMIN" || (assignment && assignmentCovers(assignment, m.projectId)))
      );
      if (!firstUnread) continue;
      const alreadyNotified = await prisma.notification.findFirst({
        where: { accountId, type, recipientEmail: member.email, createdAt: { gte: firstUnread.createdAt } },
        select: { id: true },
      });
      if (alreadyNotified) continue;
      const record = await queueNotification({
        accountId,
        type,
        recipientEmail: member.email,
        subject: `New chat message: ${client.name}`,
        metadata: {
          heading: `New message in the ${client.name} chat`,
          lines: [
            `Hello ${member.name || "there"},`,
            `There is a new message in the ${client.name} chat that has not been read for 10 minutes.`,
            "Open ClientHub to read and reply.",
          ],
          buttonText: "Open Chat",
          buttonUrl: `${appUrl}/dashboard`,
        },
      });
      if (record) queued++;
    }

    // Client: team replies the client has not read within 10 minutes (read = opened the chat on the portal)
    if (client.email) {
      const clientRead = await prisma.messageRead.findFirst({
        where: { clientId, isClient: true, userId: null },
        select: { lastReadAt: true },
      });
      const firstUnreadTeam = messages.find(
        (m: any) => m.senderType === "TEAM" && (!clientRead || m.createdAt > clientRead.lastReadAt)
      );
      if (firstUnreadTeam) {
        const alreadyNotified = await prisma.notification.findFirst({
          where: { accountId, type, recipientEmail: client.email.trim().toLowerCase(), createdAt: { gte: firstUnreadTeam.createdAt } },
          select: { id: true },
        });
        if (!alreadyNotified) {
          // The raw portal token is never stored (only its hash), so the email points to the client's existing link
          const record = await queueNotification({
            accountId,
            type,
            recipientEmail: client.email,
            subject: "You have a new message",
            metadata: {
              heading: "You have a new message",
              lines: [
                `Hello ${client.name},`,
                "Your project team has sent you a new message.",
                "Open your private client link and go to Team Chat to read it.",
              ],
            },
          });
          if (record) queued++;
        }
      }
    }
  }
  return queued;
}
