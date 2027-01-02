const NOTICE_DAYS = 30;
const MAX_AHEAD_DAYS = 365;

/** The first instant of a `yyyy-mm-dd` day where the admin is. */
export function dayStart(day: string): Date {
  const [year, month, date] = day.split("-").map(Number);
  return new Date(year, month - 1, date);
}

function day(value: Date): string {
  const two = (part: number) => String(part).padStart(2, "0");
  return `${value.getFullYear()}-${two(value.getMonth() + 1)}-${two(value.getDate())}`;
}

/** The first day that starts at or after `instant`. */
function firstDayFrom(instant: Date): Date {
  const first = new Date(instant);
  first.setHours(0, 0, 0, 0);
  if (first < instant) first.setDate(first.getDate() + 1);
  return first;
}

/**
 * The days the API accepts for a new version: ahead of now, 30 days ahead when users need notice, not before
 * the current version takes effect, and at most a year out.
 */
export function effectiveDays({
  now,
  needsNotice,
  currentEffectiveAt,
}: {
  now: Date;
  needsNotice: boolean;
  currentEffectiveAt?: string;
}): { min: string; max: string } {
  const notice = new Date(now);
  if (needsNotice) notice.setDate(notice.getDate() + NOTICE_DAYS);
  const current = new Date(currentEffectiveAt ?? now);
  const floor = current > notice ? current : notice;
  const latest = new Date(now);
  latest.setDate(latest.getDate() + MAX_AHEAD_DAYS);
  return { min: day(firstDayFrom(floor)), max: day(latest) };
}
