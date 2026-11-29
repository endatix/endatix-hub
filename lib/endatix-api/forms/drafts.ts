import type { EndatixApi } from "../endatix-api";
import { ApiResult } from "../shared/api-result";
import { Result } from "@/lib/result";
import { validateEndatixId } from "@/lib/utils/type-validators";
import type {
  DraftAcknowledgement,
  DraftComparison,
  VersionedDraftComparison,
  FormCheckReport,
  DraftJournalBatch,
  FormDraft,
  ReviewedLiveTarget,
} from "./types";
import { versionedFormRequest } from "./versioned-form-request";
import type { DraftObservation } from "./draft-observation";

export class FormDrafts {
  constructor(private readonly api: EndatixApi) {}

  async checks(formId: string): Promise<ApiResult<FormCheckReport>> {
    const id = validateEndatixId(formId, "formId");
    if (Result.isError(id)) return ApiResult.validationError(id.message);
    return this.api.post(`/forms/${id.value}/draft/checks`, {});
  }

  async compare(formId: string): Promise<ApiResult<VersionedDraftComparison>> {
    const id = validateEndatixId(formId, "formId");
    if (Result.isError(id)) return ApiResult.validationError(id.message);
    const reply = await this.api.getStream(`/forms/${id.value}/draft/diff?against=published`);
    if (!reply.success) return reply;
    try {
      const comparison: DraftComparison = await reply.data.json();
      return ApiResult.success({...comparison, eTag:reply.data.headers.get("ETag")});
    } catch {
      return ApiResult.jsonParseError("Could not read the draft comparison.");
    }
  }

  async get(formId: string): Promise<ApiResult<FormDraft>> {
    const id = validateEndatixId(formId, "formId");
    if (Result.isError(id)) return ApiResult.validationError(id.message);
    return this.api.get(`/forms/${id.value}/draft`);
  }

  async replace(
    formId: string,
    version: string | DraftObservation,
    jsonData: string,
  ): Promise<ApiResult<FormDraft>> {
    const request = versionedFormRequest(formId, version);
    if (!request.success) return request;
    const { path, options } = request.data;
    return this.api.put(`${path}/draft`, { jsonData }, options);
  }

  async append(
    formId: string,
    version: string | DraftObservation,
    batch: DraftJournalBatch,
  ): Promise<ApiResult<DraftAcknowledgement>> {
    const request = versionedFormRequest(formId, version);
    if (!request.success) return request;
    const { path, options } = request.data;
    return this.api.patch(`${path}/draft`, batch, options);
  }

  async discard(
    formId: string,
    version: string | DraftObservation | (DraftObservation & {liveTarget: ReviewedLiveTarget}),
  ): Promise<ApiResult<FormDraft>> {
    const request = versionedFormRequest(formId, version);
    if (!request.success) return request;
    const { path, options } = request.data;
    if (typeof version === "object" && "liveTarget" in version) {
      const target = version.liveTarget;
      if (!target?.liveTargetToken?.trim() || !Number.isSafeInteger(target.publishedNumber) || target.publishedNumber < 1)
        return ApiResult.validationError("Review the live version before discarding.");
      options.headers["If-Live-Target"] = target.liveTargetToken;
    }
    return this.api.delete(`${path}/draft`, options);
  }
}
