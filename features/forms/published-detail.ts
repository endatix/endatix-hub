import {
  formatCalendarDate,
  formatRelativeOrCompactDateTime,
} from "@/lib/date-utils";
import type { Form } from "@/types";

/** Who published the live version and when. Releases before 0.9.6 recorded no publisher, so their date claims no publish. */
export function publishedDetail(form: Form): string {
  if (form.publishedBy === null)
    return `Live since ${formatCalendarDate(form.publishedAt)}`;
  const when = formatRelativeOrCompactDateTime(form.publishedAt, new Date());
  const by = form.publishedByName ? ` by ${form.publishedByName}` : "";
  return `Published ${when}${by}`;
}
