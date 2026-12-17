/** Start and end of a meeting as typed in a form: dates "YYYY-MM-DD", times "HH:mm", in the person's own timezone. */
export interface MeetingTimes {
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
}

const pad = (n: number) => String(n).padStart(2, "0");
const dateOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const timeOf = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

/** Time allowed between choosing a start and saving the form. */
const GRACE_MS = 5 * 60 * 1000;

/** True when a meeting cannot start at this moment any more. Used by the forms and by the server. */
export const startHasPassed = (start: Date, now = new Date()) => start.getTime() < now.getTime() - GRACE_MS;

/** A new meeting: today at 10 AM, or the next full hour when that has passed, or tomorrow late in the evening. */
export function newMeetingTimes(now = new Date()): MeetingTimes {
  const start = new Date(now);
  if (now.getHours() < 10) start.setHours(10, 0, 0, 0);
  else if (now.getHours() < 23) start.setHours(now.getHours() + 1, 0, 0, 0);
  else {
    start.setDate(start.getDate() + 1);
    start.setHours(10, 0, 0, 0);
  }
  const date = dateOf(start);
  return keepEndAfterStart({ startDate: date, startTime: timeOf(start), endDate: date, endTime: timeOf(start) });
}

/** Choosing today with a time that has already passed moves the start to the next full hour (or the next minute). */
export function keepStartAhead(times: MeetingTimes, now = new Date()): MeetingTimes {
  if (times.startDate !== dateOf(now) || times.startTime >= timeOf(now)) return times;
  const next = new Date(now);
  if (now.getHours() < 23) next.setHours(now.getHours() + 1, 0, 0, 0);
  return { ...times, startTime: timeOf(next) };
}

/** For a start today: the time it must be later than, so the current minute is still allowed. */
export function startTimeAfter({ startDate }: MeetingTimes, now = new Date()): string | undefined {
  const previousMinute = new Date(now.getTime() - 60_000);
  return startDate === dateOf(now) && dateOf(previousMinute) === startDate ? timeOf(previousMinute) : undefined;
}

// "YYYY-MM-DDTHH:mm" sorts in time order, so text comparison is enough
const endsAfterStart = (t: MeetingTimes) => `${t.endDate}T${t.endTime}` > `${t.startDate}T${t.startTime}`;

/**
 * Keeps the end after the start. An end that is still later stays as it is; otherwise it becomes one hour
 * after the start (on the next day when the start is after 11 PM). A start date after the end date is left alone:
 * the date fields mark it as not allowed.
 */
export function keepEndAfterStart(times: MeetingTimes): MeetingTimes {
  if (!times.startDate || !times.startTime || !times.endDate || !times.endTime) return times;
  if (times.startDate > times.endDate || endsAfterStart(times)) return times;
  const [y, m, d] = times.startDate.split("-").map(Number);
  const [h, min] = times.startTime.split(":").map(Number);
  const end = new Date(y, m - 1, d, h + 1, min);
  return {
    ...times,
    endDate: dateOf(end),
    endTime: timeOf(end),
  };
}

/** The time the end must be later than, or undefined when the meeting ends on a later day. */
export function endTimeAfter({ startDate, startTime, endDate }: MeetingTimes): string | undefined {
  return startDate && startDate === endDate ? startTime : undefined;
}
