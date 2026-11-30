import type { EndatixApi } from "../endatix-api";
import { ApiResult } from "../shared/api-result";
import { Result } from "@/lib/result";
import { validateEndatixId } from "@/lib/utils/type-validators";
import type { FormPublication, FormPublicationCheck, StartPublicationRequest } from "./types";
import { versionedFormRequest } from "./versioned-form-request";
import type { DraftObservation } from "./draft-observation";

export class FormPublications {
  constructor(private readonly api: EndatixApi) {}

  async check(formId: string, observed: DraftObservation, refresh = false): Promise<ApiResult<FormPublicationCheck>> {
    const request = versionedFormRequest(formId, observed);
    if (!request.success) return request;
    const {path, options} = request.data;
    return this.api.post(`${path}/publications`, refresh ? {mode:"check", refresh:true} : {mode:"check"}, options);
  }

  async latestCheck(formId: string, observed: DraftObservation): Promise<ApiResult<FormPublicationCheck>> {
    const request = versionedFormRequest(formId, observed);
    if (!request.success) return request;
    const {path,options} = request.data;
    return this.api.get(`${path}/publications/latest-check`, options);
  }

  async start(
    formId: string,
    version: string | DraftObservation,
    body: StartPublicationRequest,
  ): Promise<ApiResult<FormPublication>> {
    const request = versionedFormRequest(formId, version);
    if (!request.success) return request;
    const { path, options } = request.data;
    const {partials,note,acknowledgedFindingProofs}=body;
    return this.api.post(`${path}/publications`, {partials,acknowledgedFindings:[],acknowledgedFindingProofs,note}, options);
  }

  async get(
    formId: string,
    publicationId: string,
  ): Promise<ApiResult<FormPublication>> {
    return this.item(formId,publicationId);
  }

  async getCheck(formId:string, checkId:string): Promise<ApiResult<FormPublicationCheck>> {
    return this.item(formId,checkId);
  }

  private async item<T>(formId:string, publicationId:string): Promise<ApiResult<T>> {
    const form = validateEndatixId(formId, "formId");
    if (Result.isError(form)) return ApiResult.validationError(form.message);
    const publication = validateEndatixId(publicationId, "publicationId");
    if (Result.isError(publication))
      return ApiResult.validationError(publication.message);
    return this.api.get(
      `/forms/${form.value}/publications/${publication.value}`,
    );
  }
}
