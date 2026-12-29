import { isNeverPublished } from "@/lib/forms/is-never-published";
import type { Form } from "@/types";

/** What has to happen before a personalized link opens. */
export type LinksWaitFor = "publish" | "publishAndOpen" | "open";

/** Undefined when the links open now. Publishing leaves a form that is off closed. */
export function linksWaitFor(
  form: Pick<Form, "isEnabled" | "publishedAt">,
): LinksWaitFor | undefined {
  if (isNeverPublished(form))
    return form.isEnabled ? "publish" : "publishAndOpen";
  return form.isEnabled ? undefined : "open";
}
