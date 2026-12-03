const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Due date of an invoice for display and reminders. An "Upon receipt" invoice (no due date)
 * is due on the day it was sent. Only SENT invoices can be overdue.
 */
export function invoiceDueInfo(inv: { status?: string; dueDate?: string | Date | null; sentAt?: string | Date | null }, now = new Date()) {
  const dueRaw = inv.dueDate || inv.sentAt;
  if (!dueRaw) return { due: null as Date | null, overdue: false, daysOverdue: 0 };
  const due = new Date(dueRaw);
  const endOfDueDay = new Date(due);
  endOfDueDay.setHours(23, 59, 59, 999);
  const overdue = inv.status === "SENT" && now.getTime() > endOfDueDay.getTime();
  const daysOverdue = overdue ? Math.max(1, Math.floor((now.getTime() - endOfDueDay.getTime()) / DAY_MS) + 1) : 0;
  return { due, overdue, daysOverdue };
}
