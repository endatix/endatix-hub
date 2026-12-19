import { z } from "zod";
import { Result } from "@/lib/result";
import { validateEndatixId } from "@/lib/utils/type-validators";
import type { EndatixApi } from "../endatix-api";
import { ApiResult } from "../shared/api-result";
import { preconditionPayload } from "../shared/precondition";
import type { DraftObservation } from "./draft-observation";
import {
  formDraftSchema,
  type DraftAcknowledgement,
  type DraftComparison,
  type DraftJournalBatch,
  type FormDraft,
  type ReviewedLiveTarget,
  type VersionedDraftComparison,
} from "./draft-types";
import { versionedFormRequest } from "./versioned-form-request";

/** A discard that resets to the live version the author reviewed, not to whatever is live now. */
export type GuardedDiscard = DraftObservation & {
  liveTarget: ReviewedLiveTarget;
};

const staleDraftPayload = z.object({ draft: formDraftSchema });

/** The draft that won the race, from a stale write's 412; `undefined` when the API sent none. */
export function staleDraft(result: ApiResult<unknown>): FormDraft | undefined {
  return preconditionPayload(result, staleDraftPayload)?.draft;
}

function isReviewed(target: ReviewedLiveTarget | undefined): boolean {
  if (!target?.liveTargetToken?.trim()) return false;
  return (
    Number.isSafeInteger(target.publishedNumber) && target.publishedNumber >= 1
  );
}

/** The form draft routes: read, replace, append an autosave, discard, and compare with the published form. */
export class FormDrafts {
  constructor(private readonly api: EndatixApi) {}

  async get(formId: string): Promise<ApiResult<FormDraft>> {
    const id = validateEndatixId(formId, "formId");
    if (Result.isError(id)) return ApiResult.validationError(id.message);
    return this.api.get(`/forms/${id.value}/draft`);
  }

  async compare(formId: string): Promise<ApiResult<VersionedDraftComparison>> {
    const id = validateEndatixId(formId, "formId");
    if (Result.isError(id)) return ApiResult.validationError(id.message);
    const reply = await this.api.getStream(
      `/forms/${id.value}/draft/diff?against=published`,
    );
    if (!reply.success) return reply;
    try {
      const comparison: DraftComparison = await reply.data.json();
      const eTag = reply.data.headers.get("ETag");
      return ApiResult.success({ ...comparison, eTag });
    } catch {
      return ApiResult.jsonParseError("Could not read the draft comparison.");
    }
  }

  async replace(
    formId: string,
    observed: string | DraftObservation,
    jsonData: string,
  ): Promise<ApiResult<FormDraft>> {
    const request = versionedFormRequest(formId, observed);
    if (!request.success) return request;
    const { path, options } = request.data;
    return this.api.put(`${path}/draft`, { jsonData }, options);
  }

  async append(
    formId: string,
    observed: string | DraftObservation,
    batch: DraftJournalBatch,
  ): Promise<ApiResult<DraftAcknowledgement>> {
    const request = versionedFormRequest(formId, observed);
    if (!request.success) return request;
    const { path, options } = request.data;
    return this.api.patch(`${path}/draft`, batch, options);
  }

  /** Restores the live survey to the draft. With `liveTarget`, fails with 412 when the live version changed. */
  async discard(
    formId: string,
    observed: string | DraftObservation | GuardedDiscard,
  ): Promise<ApiResult<FormDraft>> {
    const request = versionedFormRequest(formId, observed);
    if (!request.success) return request;
    const { path, options } = request.data;
    if (typeof observed === "object" && "liveTarget" in observed) {
      if (!isReviewed(observed.liveTarget)) {
        return ApiResult.validationError(
          "Review the live version before discarding.",
        );
      }
      options.headers["If-Live-Target"] = observed.liveTarget.liveTargetToken;
    }
    return this.api.delete(`${path}/draft`, options);
  }
}
