import { formatDetailsDateTime } from "@/lib/date-utils";

const timeFormatter = new Intl.DateTimeFormat("en-US", { timeStyle: "short" });

/** The time alone for today, which is nearly always. */
export function whenEdited(editedAt: number | string) {
  const date = new Date(editedAt);
  const isToday = date.toDateString() === new Date().toDateString();
  return isToday ? timeFormatter.format(date) : formatDetailsDateTime(date);
}
