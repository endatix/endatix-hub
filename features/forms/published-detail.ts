import {
  formatCalendarDate,
  formatRelativeOrCompactDateTime,
} from "@/lib/date-utils";
import type { Form } from "@/types";

/** When the live version was published, and by whom where that is known. */
export function publishedDetail(form: Form): string {
  if (form.publishedBy === null)
    return `Live since ${formatCalendarDate(form.publishedAt)}`;
  const when = formatRelativeOrCompactDateTime(form.publishedAt, new Date());
  const by = form.publishedByName ? ` by ${form.publishedByName}` : "";
  return `Published ${when}${by}`;
}
