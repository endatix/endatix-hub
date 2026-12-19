import { z } from "zod";
import { Result } from "@/lib/result";
import { validateEndatixId } from "@/lib/utils/type-validators";
import type { EndatixApi } from "../endatix-api";
import { ApiResult } from "../shared/api-result";
import { preconditionPayload } from "../shared/precondition";
import { isDraftToken, type DraftObservation } from "./draft-observation";
import {
  draftComparisonSchema,
  formDraftSchema,
  type DraftAcknowledgement,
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

// A read whose body is not the shape the API documents is refused, not passed on as typed.
function checked<T>(
  result: ApiResult<unknown>,
  schema: z.ZodType<T>,
  what: string,
): ApiResult<T> {
  if (!result.success) return result;
  const parsed = schema.safeParse(result.data);
  if (parsed.success) return ApiResult.success(parsed.data);
  return ApiResult.jsonParseError(`Could not read the ${what}.`);
}

async function jsonOf(response: Response): Promise<ApiResult<unknown>> {
  try {
    return ApiResult.success(await response.json());
  } catch {
    return ApiResult.success(undefined);
  }
}

function isReviewed(target: ReviewedLiveTarget | undefined): boolean {
  if (!isDraftToken(target?.liveTargetToken)) return false;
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
    const read = await this.api.get<unknown>(`/forms/${id.value}/draft`);
    return checked(read, formDraftSchema, "draft");
  }

  async compare(formId: string): Promise<ApiResult<VersionedDraftComparison>> {
    const id = validateEndatixId(formId, "formId");
    if (Result.isError(id)) return ApiResult.validationError(id.message);
    const reply = await this.api.getStream(
      `/forms/${id.value}/draft/diff?against=published`,
    );
    if (!reply.success) return reply;
    const body = await jsonOf(reply.data);
    const comparison = checked(body, draftComparisonSchema, "draft comparison");
    if (!comparison.success) return comparison;
    const eTag = reply.data.headers.get("ETag");
    return ApiResult.success({ ...comparison.data, eTag });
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
