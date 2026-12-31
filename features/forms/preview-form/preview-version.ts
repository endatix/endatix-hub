import { hasWaitingEdits } from "@/features/forms/form-workspace/form-status";
import { isNeverPublished } from "@/lib/forms/is-never-published";
import { withBasePath } from "@/lib/hosting/base-path";
import type { Form } from "@/types";

/** Which of the form's two definitions a preview shows. */
export type PreviewVersion = "draft" | "live";

export const toPreviewVersion = (value: unknown): PreviewVersion =>
  value === "live" ? "live" : "draft";

/** What the dialog needs to know about the form's versions, and no more of the form. */
export type PreviewSummary = {
  neverPublished: boolean;
  /** The draft differs from the live version. */
  waitingEdits: boolean;
  isEnabled: boolean;
  activeNumber?: number;
  publishedAt?: Date | string;
};

export const previewSummaryOf = (form: Form): PreviewSummary => ({
  neverPublished: isNeverPublished(form),
  waitingEdits: hasWaitingEdits(form),
  isEnabled: form.isEnabled,
  activeNumber: form.activeNumber ?? undefined,
  publishedAt: form.publishedAt ?? undefined,
});

/** The page the dialog frames. */
export const previewSrc = (formId: string, version: PreviewVersion): string =>
  withBasePath(`/forms/${formId}/preview?version=${version}`);
