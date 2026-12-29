import type { StatusTone } from "@/components/common/status-badge";
import { isNeverPublished } from "@/lib/forms/is-never-published";
import type { Form } from "@/types";

export type FormStatus = {
  state: "open" | "closed" | "notPublished";
  tone: StatusTone;
  label: string;
  detail: string;
};

const OPEN: FormStatus = {
  state: "open",
  tone: "on",
  label: "Open",
  detail: "Accepting submissions",
};
const CLOSED: FormStatus = {
  state: "closed",
  tone: "off",
  label: "Closed",
  detail: "Not accepting submissions",
};
const NOT_PUBLISHED: FormStatus = {
  state: "notPublished",
  tone: "attention",
  label: "Not published yet",
  detail: "Publish it to accept submissions",
};
/** Publishing leaves a form that is off closed, so its first publish is not enough. */
const NOT_PUBLISHED_AND_OFF: FormStatus = {
  ...NOT_PUBLISHED,
  detail: "Publish and open it to accept submissions",
};

/** Whether the form takes responses. Before the first publish nothing can be closed, so that comes first. */
export function formStatusOf(
  form: Pick<Form, "isEnabled" | "publishedAt">,
): FormStatus {
  if (isNeverPublished(form))
    return form.isEnabled ? NOT_PUBLISHED : NOT_PUBLISHED_AND_OFF;
  return form.isEnabled ? OPEN : CLOSED;
}

/** The status in one sentence. Someone who may not publish is not asked to. */
export const formStatusDetail = (
  status: FormStatus,
  mayPublish: boolean,
): string =>
  status.state === "notPublished" && !mayPublish
    ? "Nobody can respond yet"
    : status.detail;

/** Whether a live form has edits its respondents don't get yet. Before the first publish everything is unpublished, so nothing is marked. */
export const hasWaitingEdits = (
  form: Pick<Form, "publishedAt" | "hasUnpublishedChanges">,
): boolean => form.hasUnpublishedChanges === true && !isNeverPublished(form);
