import { appendDateRangeFilters } from "../shared/list-query";
import {
  appendQueryParam,
  appendQueryParams,
  buildEndpointWithQuery,
} from "../shared/query-params";
import { EndatixApi } from "../endatix-api";
import { ApiResult } from "../shared/api-result";
import { ifMatch } from "../shared/precondition";
import type { PagedResponse } from "../shared/types";
import { ActiveDefinition, Form } from "@/types";
import { Result } from "@/lib/result";
import { validateEndatixId } from "@/lib/utils/type-validators";
import {
  CreateFormAccessTokenRequest,
  FormAccessTokenResponse,
  FormsListRequest,
  FormPdfSettings,
  GetPublicFormAccessRequest,
  PublicFormAccessResponse,
  UpdateFormRequest,
} from "./types";
import { CreateFormRequest } from "@/lib/form-types";
import { FormDrafts } from "./drafts";
import { FormPublications } from "./publications";

export class Forms {
  private _drafts?: FormDrafts;
  private _publications?: FormPublications;

  constructor(private readonly endatix: EndatixApi) {}

  /** The form's draft: read, write, discard and compare with the published form. */
  get drafts(): FormDrafts {
    this._drafts ??= new FormDrafts(this.endatix);
    return this._drafts;
  }

  /** The form's publications: publish or check a saved draft, and follow the run. */
  get publications(): FormPublications {
    this._publications ??= new FormPublications(this.endatix);
    return this._publications;
  }

  async create(request: CreateFormRequest): Promise<ApiResult<Form>> {
    return this.endatix.post<Form>("/forms", request);
  }

  async list(
    request: FormsListRequest = {},
  ): Promise<ApiResult<PagedResponse<Form>>> {
    return this.endatix.get<PagedResponse<Form>>(
      buildListFormsEndpoint(request),
    );
  }

  async get(formId: string): Promise<ApiResult<Form>> {
    const validateFormIdResult = validateEndatixId(formId, "formId");
    if (Result.isError(validateFormIdResult)) {
      return ApiResult.validationError(validateFormIdResult.message);
    }
    return this.endatix.get<Form>(`/forms/${validateFormIdResult.value}`);
  }

  async update(
    formId: string,
    request: UpdateFormRequest,
  ): Promise<ApiResult<void>> {
    const validateFormIdResult = validateEndatixId(formId, "formId");
    if (Result.isError(validateFormIdResult)) {
      return ApiResult.validationError(validateFormIdResult.message);
    }
    return this.endatix.patch<void>(
      `/forms/${validateFormIdResult.value}`,
      request,
    );
  }

  async delete(formId: string): Promise<ApiResult<void>> {
    const validateFormIdResult = validateEndatixId(formId, "formId");
    if (Result.isError(validateFormIdResult)) {
      return ApiResult.validationError(validateFormIdResult.message);
    }
    return this.endatix.delete<void>(`/forms/${validateFormIdResult.value}`);
  }

  /**
   * Gets the form's active definition. Sends the client's credential when it has one, else reads anonymously.
   */
  async getActiveDefinition(
    formId: string,
  ): Promise<ApiResult<ActiveDefinition>> {
    const id = validateEndatixId(formId, "formId");
    if (Result.isError(id)) return ApiResult.validationError(id.message);
    return this.endatix.get<ActiveDefinition>(`/forms/${id.value}/definition`, {
      requireAuth: false,
    });
  }

  async getSettings(formId: string): Promise<ApiResult<FormPdfSettings>> {
    const id = validateEndatixId(formId, "formId");
    if (Result.isError(id)) return ApiResult.validationError(id.message);
    return this.endatix.get(`/forms/${id.value}/settings`);
  }

  async updatePdfSettings(
    formId: string,
    settings: FormPdfSettings,
  ): Promise<ApiResult<FormPdfSettings>> {
    const id = validateEndatixId(formId, "formId");
    if (Result.isError(id)) return ApiResult.validationError(id.message);
    if (
      typeof settings?.version !== "string" ||
      typeof settings.pdf?.usesFormTheme !== "boolean"
    ) {
      return ApiResult.validationError("Invalid PDF settings or version.");
    }
    const header = ifMatch(settings.version);
    if (!header.success) return header;
    return this.endatix.patch(
      `/forms/${id.value}/settings`,
      { pdf: { usesFormTheme: settings.pdf.usesFormTheme } },
      header.data,
    );
  }

  /**
   * Gets a form access JWT for browser calls to public form related endpoints & resources.
   */
  async createFormAccessToken(
    formId: string,
    body: CreateFormAccessTokenRequest = {},
  ): Promise<ApiResult<FormAccessTokenResponse>> {
    const validateFormIdResult = validateEndatixId(formId, "formId");
    if (Result.isError(validateFormIdResult)) {
      return ApiResult.validationError(validateFormIdResult.message);
    }

    return this.endatix.post<FormAccessTokenResponse>(
      `/public/forms/${validateFormIdResult.value}/access-tokens`,
      body,
      { requireAuth: false },
    );
  }

  /**
   * Resolves public-form permissions via OSS PublicFormAccessPolicy.
   * Pass hub session token for private forms; optional respondent token as query params.
   */
  async getPublicFormAccess(
    formId: string,
    request: GetPublicFormAccessRequest = {},
    requireAuth = false,
  ): Promise<ApiResult<PublicFormAccessResponse>> {
    const validateFormIdResult = validateEndatixId(formId, "formId");
    if (Result.isError(validateFormIdResult)) {
      return ApiResult.validationError(validateFormIdResult.message);
    }

    const params = new URLSearchParams();
    if (request.token) {
      params.set("token", request.token);
    }
    if (request.tokenType) {
      params.set("tokenType", request.tokenType);
    }
    const query = params.toString();
    const path = `/public/forms/${validateFormIdResult.value}/access${
      query ? `?${query}` : ""
    }`;

    return this.endatix.get<PublicFormAccessResponse>(path, {
      requireAuth,
      headers: request.acceptLanguage
        ? { "Accept-Language": request.acceptLanguage }
        : undefined,
    });
  }
}

export function buildListFormsEndpoint(request: FormsListRequest): string {
  const searchParams = new URLSearchParams();
  appendQueryParams(searchParams, [
    ["page", request.page],
    ["pageSize", request.pageSize],
    ["search", request.search],
    ["isEnabled", request.isEnabled],
    ["isPublic", request.isPublic],
    ["isPublished", request.isPublished],
    ["sortBy", request.sortBy],
    ["sortDir", request.sortDir],
    ["folderId", request.folderId],
  ]);
  appendDateRangeFilters(searchParams, request, ["created", "modified"]);

  if (request.unassignedOnly) {
    appendQueryParam(searchParams, "filter", "folderId:null");
  } else if (request.themeId) {
    appendQueryParam(searchParams, "filter", `themeId:${request.themeId}`);
  } else if (request.filter) {
    appendQueryParam(searchParams, "filter", request.filter);
  }

  return buildEndpointWithQuery("/forms", searchParams);
}
