import { dateInTimeZone } from "@/lib/utils/schedule";
import { getOfficeSchedule } from "./timerEngine";

/** Calendar day of a value in the account's office timezone. A plain "YYYY-MM-DD" is already a day. */
function dayOf(value: Date | string, timeZone: string): string {
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  return dateInTimeZone(new Date(value), timeZone);
}

/**
 * True when a date being planned (meeting, invoice due date) is before today in the account's office timezone.
 * `unchangedFrom`: the saved date, so a record that is already in the past can still be edited without moving it.
 */
export async function isPastDay(accountId: string, value: Date | string, unchangedFrom?: Date | string): Promise<boolean> {
  const schedule = await getOfficeSchedule(accountId).catch(() => null);
  const timeZone = schedule?.timezone || "Asia/Kolkata";
  const day = dayOf(value, timeZone);
  if (unchangedFrom && day === dayOf(unchangedFrom, timeZone)) return false;
  return day < dateInTimeZone(new Date(), timeZone);
}
