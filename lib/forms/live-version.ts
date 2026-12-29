import { toValidDate } from "@/lib/date-utils";
import type { Form } from "@/types";

/**
 * Whether the API says when the draft was last edited and who published. It sends `draftModifiedAt`
 * on every form, null without a draft; an older API leaves the field out.
 */
export const sendsLiveVersion = (
  form: Pick<Form, "draftModifiedAt">,
): boolean => form.draftModifiedAt !== undefined;

/** When the form or its draft last changed. Saved edits go to the draft and leave the form's own date. */
export function lastChangedAt(
  form: Pick<Form, "modifiedAt" | "draftModifiedAt">,
): Date | undefined {
  const times = [form.modifiedAt, form.draftModifiedAt]
    .map((date) => toValidDate(date)?.getTime())
    .filter((time) => time !== undefined);
  return times.length > 0 ? new Date(Math.max(...times)) : undefined;
}
