import { prisma } from "@/lib/prisma";
import { getSmtpSettings, createTransporter } from "./emailService";

export interface QueueNotificationParams {
  accountId: string;
  type: string;
  recipientEmail: string;
  subject: string;
  bodyHtml?: string;
  metadata?: Record<string, any>;
  scheduledFor?: Date;
}

/**
 * Settings → email toggle key for a notification type. Several types carry a suffix
 * (e.g. CHAT_UNREAD_<clientId>, RETAINER_WARNING_80%_<projectId>) or are variants of one email.
 */
export function emailPreferenceKey(type: string): string {
  if (type.startsWith("CHAT_UNREAD") || type === "NEW_CHAT_MESSAGE") return "NEW_CHAT_MESSAGE";
  if (type.startsWith("RETAINER_WARNING")) return "RETAINER_WARNING";
  if (type === "CLIENT_ASSIGNED" || type === "ASSIGNED_TO_CLIENT") return "ASSIGNED_TO_CLIENT";
  if (type.startsWith("MEETING_")) return "MEETING_INVITE";
  return type;
}

// Core client transactional emails cannot be disabled per section 8:
// "Proposal, invoice and signing emails to clients cannot be turned off."
const NON_DISABLEABLE_TYPES = ["PROPOSAL_SENT", "PROPOSAL_SIGNED", "PROPOSAL_DECLINED", "INVOICE_SENT", "PAYMENT_RECEIVED"];

/** Whether the account's Settings allow this email type (default: on). */
export async function isEmailTypeEnabled(accountId: string, type: string): Promise<boolean> {
  if (NON_DISABLEABLE_TYPES.includes(type)) return true;
  const account = await prisma.account.findUnique({
    where: { id: accountId },
    select: { emailSettings: true },
  });
  if (!account?.emailSettings) return true;
  try {
    const settings = JSON.parse(account.emailSettings);
    return settings[emailPreferenceKey(type)] !== false && settings[type] !== false;
  } catch {
    return true;
  }
}

export async function queueNotification(params: QueueNotificationParams) {
  try {
    // Check if account email settings disable this type
    if (!(await isEmailTypeEnabled(params.accountId, params.type))) {
      return null;
    }

    const record = await prisma.notification.create({
      data: {
        accountId: params.accountId,
        type: params.type,
        recipientEmail: params.recipientEmail.trim().toLowerCase(),
        subject: params.subject,
        bodyHtml: params.bodyHtml || null,
        metadata: params.metadata ? JSON.stringify(params.metadata) : null,
        scheduledFor: params.scheduledFor || new Date(),
        status: "QUEUED",
        retryCount: 0,
      },
    });

    return record;
  } catch (err: any) {
    console.error("[queueNotification error]:", err);
    return null;
  }
}

/**
 * Runs a database transaction and queues its emails only after it is saved. Queuing inside the transaction would
 * use a second connection while the first is held (slow, or stuck when only one is allowed), and would email
 * people about a change that was then rolled back.
 */
export async function transactionThenEmails<T>(
  work: (tx: any, queueEmail: (email: QueueNotificationParams) => void) => Promise<T>
): Promise<T> {
  const emails: QueueNotificationParams[] = [];
  const result = await prisma.$transaction((tx: any) => work(tx, (email) => void emails.push(email)));
  for (const email of emails) await queueNotification(email);
  return result;
}

/** SMTP transport for an account: its own saved SMTP settings, else the server environment. */
async function getTransporter(accountId: string) {
  const cfg = await getSmtpSettings(accountId);
  return { transporter: createTransporter(cfg), from: cfg.from, configured: Boolean(cfg.user && cfg.pass) };
}

/**
 * Standard ClientHub Email Layout:
 * - Agency name and logo at top of every client email (Section 8)
 * - Button with private link only (do not put prices, files or project details in body)
 * - Reply-to is Admin's email
 */
export function buildClientHubEmailHtml(options: {
  agencyName: string;
  agencyLogoUrl?: string | null;
  heading: string;
  messageLines: string[];
  buttonText?: string;
  buttonUrl?: string;
  footerNote?: string;
}) {
  const logoHtml = options.agencyLogoUrl
    ? `<img src="${options.agencyLogoUrl}" alt="${options.agencyName}" style="max-height: 48px; max-width: 200px; object-fit: contain; margin-bottom: 8px;" />`
    : `<div style="font-size: 20px; font-weight: 800; color: #1e3a8a; letter-spacing: -0.5px;">${options.agencyName}</div>`;

  const buttonHtml =
    options.buttonText && options.buttonUrl
      ? `
    <div style="margin: 32px 0; text-align: center;">
      <a href="${options.buttonUrl}" style="background-color: #2563eb; color: #ffffff; padding: 14px 28px; text-decoration: none; border-radius: 8px; font-size: 15px; font-weight: 600; display: inline-block; box-shadow: 0 2px 4px rgba(37,99,235,0.2);">
        ${options.buttonText} &rarr;
      </a>
      <div style="margin-top: 10px; font-size: 12px; color: #64748b;">
        Or copy and paste this link in your browser: <br/>
        <a href="${options.buttonUrl}" style="color: #2563eb; word-break: break-all;">${options.buttonUrl}</a>
      </div>
    </div>
  `
      : "";

  const paragraphs = options.messageLines
    .map((line) => `<p style="font-size: 15px; line-height: 1.6; color: #334155; margin: 0 0 14px 0;">${line}</p>`)
    .join("");

  return `
  <!DOCTYPE html>
  <html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${options.heading}</title>
  </head>
  <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f8fafc; margin: 0; padding: 24px; color: #0f172a;">
    <div style="max-width: 580px; margin: 0 auto; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden; box-shadow: 0 1px 3px rgba(0,0,0,0.05);">
      <!-- Header with Agency Branding -->
      <div style="padding: 24px 32px; border-bottom: 1px solid #f1f5f9; text-align: center; background-color: #ffffff;">
        ${logoHtml}
        <div style="font-size: 12px; font-weight: 600; color: #64748b; text-transform: uppercase; letter-spacing: 0.5px; margin-top: 4px;">
          ${options.agencyName} Secure Portal
        </div>
      </div>

      <!-- Main Body -->
      <div style="padding: 32px;">
        <h2 style="font-size: 20px; font-weight: 700; color: #0f172a; margin: 0 0 18px 0; letter-spacing: -0.3px;">
          ${options.heading}
        </h2>

        ${paragraphs}

        ${buttonHtml}

        <div style="padding-top: 20px; border-top: 1px solid #f1f5f9; font-size: 12px; color: #64748b; line-height: 1.5;">
          ${options.footerNote || "This is a private, secure communication from your web agency. Please do not share this private link."}
        </div>
      </div>
    </div>
  </body>
  </html>
  `;
}

/**
 * Background worker process:
 * Sends queued emails, retries up to 3 times, marks failed if exhausted.
 */
export async function processNotificationQueue() {
  // Each notification is sent with its own account's SMTP settings
  const transports = new Map<string, Awaited<ReturnType<typeof getTransporter>>>();

  // Pick up to 20 queued notifications
  const queued = await prisma.notification.findMany({
    where: {
      status: "QUEUED",
      scheduledFor: { lte: new Date() },
    },
    take: 20,
    include: {
      account: {
        select: {
          id: true,
          name: true,
          logoUrl: true,
          replyToEmail: true,
        },
      },
    },
  });

  let processedCount = 0;
  let sentCount = 0;
  let failedCount = 0;

  for (const notif of queued) {
    processedCount++;
    try {
      const adminReplyTo = notif.account?.replyToEmail || undefined;

      let html = notif.bodyHtml;
      // If metadata has render instructions, render template
      if (!html && notif.metadata) {
        try {
          const meta = JSON.parse(notif.metadata);
          html = buildClientHubEmailHtml({
            agencyName: notif.account?.name || "ClientHub Agency",
            agencyLogoUrl: notif.account?.logoUrl,
            heading: meta.heading || notif.subject,
            messageLines: meta.lines || [meta.message || notif.subject],
            buttonText: meta.buttonText,
            buttonUrl: meta.buttonUrl,
          });
        } catch {}
      }

      if (!html) {
        html = `<p>${notif.subject}</p>`;
      }

      // Check attachments in metadata
      let attachments: any[] | undefined = undefined;
      if (notif.metadata) {
        try {
          const meta = JSON.parse(notif.metadata);
          if (meta.icsContent) {
            attachments = [
              {
                filename: "invite.ics",
                content: meta.icsContent,
                contentType: `text/calendar; charset=utf-8; method=${meta.icsMethod === "CANCEL" ? "CANCEL" : "REQUEST"}`,
              },
            ];
          }
        } catch {}
      }

      // Signed proposal email: attach the signed PDF (with its audit page), generated at send time
      if (notif.metadata) {
        try {
          const meta = JSON.parse(notif.metadata);
          if (meta.signedProposalId) {
            const { generateSignedProposalPdf } = await import("./proposalPdf");
            const signed = await generateSignedProposalPdf({ proposalId: meta.signedProposalId, accountId: notif.accountId });
            if (signed) {
              attachments = [
                ...(attachments || []),
                { filename: signed.filename, content: signed.pdf, contentType: "application/pdf" },
              ];
            }
          }
        } catch (pdfErr: any) {
          console.warn(`[Notification ${notif.id}] signed PDF attachment skipped:`, pdfErr?.message);
        }
      }

      let transport = transports.get(notif.accountId);
      if (!transport) {
        transport = await getTransporter(notif.accountId);
        transports.set(notif.accountId, transport);
      }
      if (!transport.configured) {
        throw new Error("SMTP is not configured for this account");
      }
      const { transporter, from } = transport;
      await transporter.sendMail({
        from,
        to: notif.recipientEmail,
        replyTo: adminReplyTo,
        subject: notif.subject,
        html,
        attachments,
      });

      await prisma.notification.update({
        where: { id: notif.id },
        data: {
          status: "SENT",
          sentAt: new Date(),
          errorLog: null,
        },
      });

      sentCount++;
    } catch (sendErr: any) {
      console.error(`[Notification Send Error id=${notif.id}]:`, sendErr.message);
      const newRetryCount = notif.retryCount + 1;
      const isFailed = newRetryCount >= 3;

      await prisma.notification.update({
        where: { id: notif.id },
        data: {
          retryCount: newRetryCount,
          status: isFailed ? "FAILED" : "QUEUED",
          errorLog: sendErr.message || "Failed to send email",
          // Exponential backoff for retry: 1 min, 5 min, 15 min
          scheduledFor: new Date(Date.now() + newRetryCount * 5 * 60 * 1000),
        },
      });

      if (isFailed) failedCount++;
    }
  }

  return { processedCount, sentCount, failedCount };
}

/**
 * Returns any notifications that failed after 3 retries for this account
 * so they can be surfaced on the Home Dashboard (Section 8)
 */
export async function getFailedNotificationAlerts(accountId: string) {
  return prisma.notification.findMany({
    where: {
      accountId,
      status: "FAILED",
    },
    orderBy: { createdAt: "desc" },
    take: 10,
  });
}

/**
 * Re-queues failed notifications for retry delivery
 */
export async function retryFailedNotifications(accountId: string) {
  const result = await prisma.notification.updateMany({
    where: {
      accountId,
      status: "FAILED",
    },
    data: {
      status: "QUEUED",
      retryCount: 0,
      errorLog: null,
      scheduledFor: new Date(),
    },
  });

  try {
    await processNotificationQueue();
  } catch (err: any) {
    console.warn("[retryFailedNotifications immediate dispatch warn]:", err?.message);
  }

  return { retriedCount: result.count };
}

/**
 * Dismisses failed notifications so they no longer trigger the dashboard alert
 */
export async function dismissFailedNotifications(accountId: string) {
  const result = await prisma.notification.updateMany({
    where: {
      accountId,
      status: "FAILED",
    },
    data: {
      status: "DISMISSED",
    },
  });

  return { dismissedCount: result.count };
}

