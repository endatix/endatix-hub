import { z } from "zod";
import { Result } from "@/lib/result";
import { validateEndatixId } from "@/lib/utils/type-validators";
import type { EndatixApi } from "../endatix-api";
import { ApiResult } from "../shared/api-result";
import { preconditionPayload } from "../shared/precondition";
import { isDraftToken, type DraftObservation } from "./draft-observation";
import {
  draftAcknowledgementSchema,
  draftComparisonSchema,
  formCheckReportSchema,
  formDraftSchema,
  type DraftAcknowledgement,
  type FormCheckReport,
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

// A reply whose body is not the shape the API documents is refused, not passed on as typed.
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

/** The form draft routes: read, replace, append an autosave, discard, compare with the published form, and check. */
export class FormDrafts {
  constructor(private readonly api: EndatixApi) {}

  async get(formId: string): Promise<ApiResult<FormDraft>> {
    const id = validateEndatixId(formId, "formId");
    if (Result.isError(id)) return ApiResult.validationError(id.message);
    const read = await this.api.get<unknown>(`/forms/${id.value}/draft`);
    return checked(read, formDraftSchema, "draft");
  }

  /** Runs the server's draft-stage checks on the saved draft; it saves and publishes nothing. */
  async checks(formId: string): Promise<ApiResult<FormCheckReport>> {
    const id = validateEndatixId(formId, "formId");
    if (Result.isError(id)) return ApiResult.validationError(id.message);
    const report = await this.api.post<unknown>(
      `/forms/${id.value}/draft/checks`,
      {},
    );
    return checked(report, formCheckReportSchema, "draft checks");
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
    // Without its ETag a comparison cannot be acted on: it is the only Version it carries.
    if (!eTag) {
      return ApiResult.jsonParseError("The draft comparison has no ETag.");
    }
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
    const saved = await this.api.put<unknown>(
      `${path}/draft`,
      { jsonData },
      options,
    );
    return checked(saved, formDraftSchema, "saved draft");
  }

  async append(
    formId: string,
    observed: string | DraftObservation,
    batch: DraftJournalBatch,
  ): Promise<ApiResult<DraftAcknowledgement>> {
    const request = versionedFormRequest(formId, observed);
    if (!request.success) return request;
    const { path, options } = request.data;
    const ack = await this.api.patch<unknown>(`${path}/draft`, batch, options);
    return checked(ack, draftAcknowledgementSchema, "autosave acknowledgement");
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
    const restored = await this.api.delete<unknown>(`${path}/draft`, options);
    return checked(restored, formDraftSchema, "restored draft");
  }
}
