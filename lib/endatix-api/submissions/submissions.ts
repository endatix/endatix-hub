import { SubmissionData } from "@/features/submissions/types";
import { Result } from "@/lib/result";
import {
  validateEndatixId,
  validateHexToken,
} from "@/lib/utils/type-validators";
import type { EndatixApi } from "../endatix-api";
import { ApiResult } from "../shared/api-result";
import {
  appendPagingQueryParams,
  buildEndpointWithQuery,
} from "../shared/query-params";
import { appendSubmissionListFilters } from "./submission-list-query-params";
import {
  CreateSubmissionAccessTokenRequest,
  CreateSubmissionAccessTokenResponse,
  DeleteTestSubmissionsResponse,
  ExportSubmissionsRequest,
  ListSubmissionsRequest,
  ListSubmissionsResponse,
  OpenSubmissionTokens,
  Submission,
} from "./types";
import {
  SUBMISSION_LIST_DEFAULT_PAGE,
  SUBMISSION_LIST_DEFAULT_PAGE_SIZE,
} from "@/features/submissions/list-submission-query";

class PublicSubmissions {
  constructor(private readonly endatix: EndatixApi) {}

  /**
   * Create a new submission (public API - no authentication required)
   */
  async create(
    formId: string,
    submissionData: SubmissionData,
  ): Promise<ApiResult<Submission>> {
    if (!formId) {
      return ApiResult.validationError("FormId is required");
    }

    return this.endatix.post<Submission>(
      `/forms/${formId}/submissions`,
      submissionData,
      { requireAuth: false },
    );
  }

  /**
   * Record that the respondent opened the form (public API - no authentication required).
   * With no token it creates a submission; with a submission token or a share link's access
   * token it resumes that one. The first open sets `startedAt`.
   */
  async open(
    formId: string,
    tokens: OpenSubmissionTokens,
  ): Promise<ApiResult<Submission>> {
    const validateFormIdResult = validateEndatixId(formId, "formId");
    if (Result.isError(validateFormIdResult)) {
      return ApiResult.validationError(validateFormIdResult.message);
    }

    return this.endatix.post<Submission>(
      `/forms/${validateFormIdResult.value}/submissions/open`,
      tokens,
      { requireAuth: false },
    );
  }

  /**
   * Update an existing submission using token (public API - no authentication required)
   */
  async updateByToken(
    formId: string,
    token: string,
    submissionData: SubmissionData,
  ): Promise<ApiResult<Submission>> {
    const validateFormIdResult = validateEndatixId(formId, "formId");
    if (Result.isError(validateFormIdResult)) {
      return ApiResult.validationError(validateFormIdResult.message);
    }

    const validateTokenResult = validateHexToken(token, "token");
    if (Result.isError(validateTokenResult)) {
      return ApiResult.validationError(validateTokenResult.message);
    }

    return this.endatix.patch<Submission>(
      `/forms/${validateFormIdResult.value}/submissions/by-token/${validateTokenResult.value}`,
      submissionData,
      { requireAuth: false },
    );
  }

  /**
   * Get a submission by token (public API - no authentication required)
   */
  async getByToken(
    formId: string,
    token: string,
  ): Promise<ApiResult<Submission>> {
    const validateFormIdResult = validateEndatixId(formId, "formId");
    if (Result.isError(validateFormIdResult)) {
      return ApiResult.validationError(validateFormIdResult.message);
    }

    const validateTokenResult = validateHexToken(token, "token");
    if (Result.isError(validateTokenResult)) {
      return ApiResult.validationError(validateTokenResult.message);
    }

    return this.endatix.get<Submission>(
      `/forms/${validateFormIdResult.value}/submissions/by-token/${validateTokenResult.value}`,
      { requireAuth: false },
    );
  }

  /**
   * Get a submission by access token (public API - no authentication required).
   * Requires 'view' permission in the token.
   */
  async getByAccessToken(
    formId: string,
    token: string,
  ): Promise<ApiResult<Submission>> {
    const validateFormIdResult = validateEndatixId(formId, "formId");
    if (Result.isError(validateFormIdResult)) {
      return ApiResult.validationError(validateFormIdResult.message);
    }

    if (!isUsableAccessToken(token)) {
      return ApiResult.validationError("A valid access token is required");
    }

    return this.endatix.get<Submission>(
      `/forms/${validateFormIdResult.value}/submissions/by-access-token/${encodeURIComponent(token)}`,
      { requireAuth: false },
    );
  }

  /**
   * Update a submission by access token (public API - no authentication required).
   * Requires 'edit' permission in the token.
   */
  async updateByAccessToken(
    formId: string,
    token: string,
    submissionData: SubmissionData,
  ): Promise<ApiResult<Submission>> {
    const validateFormIdResult = validateEndatixId(formId, "formId");
    if (Result.isError(validateFormIdResult)) {
      return ApiResult.validationError(validateFormIdResult.message);
    }

    if (!isUsableAccessToken(token)) {
      return ApiResult.validationError("A valid access token is required");
    }

    return this.endatix.patch<Submission>(
      `/forms/${validateFormIdResult.value}/submissions/by-access-token/${encodeURIComponent(token)}`,
      submissionData,
      { requireAuth: false },
    );
  }
}

/**
 * Rejects an empty token and the dot segments: "." and ".." survive encodeURIComponent,
 * and fetch collapses them into a parent path.
 */
function isUsableAccessToken(token: string): boolean {
  return Boolean(token) && token !== "." && token !== "..";
}

export class Submissions {
  private _public?: PublicSubmissions;

  constructor(private readonly endatix: EndatixApi) {}

  /**
   * Public API methods (no authentication required)
   */
  get public(): PublicSubmissions {
    if (!this._public) {
      this._public = new PublicSubmissions(this.endatix);
    }
    return this._public;
  }

  /**
   * Exports form submissions in the specified format (CSV, JSON, etc.)
   * Returns a streaming response for direct download with all headers preserved
   */
  async export(
    request: ExportSubmissionsRequest,
  ): Promise<ApiResult<Response>> {
    const {
      formId,
      exportFormat,
      exportFormatId,
      exportId,
      includeTestSubmissions,
      columnScope,
      locale,
      completionStatus,
      collectionStatus,
      createdFrom,
      createdTo,
      startedFrom,
      startedTo,
      completedFrom,
      completedTo,
      modifiedFrom,
      modifiedTo,
      minSubmissionId,
      maxSubmissionId,
    } = request;

    const validateFormIdResult = validateEndatixId(formId, "formId");
    if (Result.isError(validateFormIdResult)) {
      return ApiResult.validationError(validateFormIdResult.message);
    }

    const validatedFormId = validateFormIdResult.value;

    let exportFormatIdValue: string | undefined;
    if (exportFormatId) {
      const validateExportFormatIdResult = validateEndatixId(
        exportFormatId,
        "exportFormatId",
      );
      if (Result.isError(validateExportFormatIdResult)) {
        return ApiResult.validationError(validateExportFormatIdResult.message);
      }
      exportFormatIdValue = validateExportFormatIdResult.value;
    }

    return this.endatix.postStream(
      `/forms/${validatedFormId}/submissions/export`,
      {
        exportFormat,
        exportFormatId: exportFormatIdValue,
        exportId,
        includeTestSubmissions,
        columnScope,
        locale,
        completionStatus,
        collectionStatus,
        createdFrom,
        createdTo,
        startedFrom,
        startedTo,
        completedFrom,
        completedTo,
        modifiedFrom,
        modifiedTo,
        minSubmissionId,
        maxSubmissionId,
      },
    );
  }

  /**
   * List all submissions for a form with optional filters
   */
  async list(
    formId: string,
    request: ListSubmissionsRequest = {},
  ): Promise<ApiResult<ListSubmissionsResponse>> {
    const validateFormIdResult = validateEndatixId(formId, "formId");
    if (Result.isError(validateFormIdResult)) {
      return ApiResult.validationError(validateFormIdResult.message);
    }

    const params = new URLSearchParams();
    appendPagingQueryParams(params, request, {
      page: SUBMISSION_LIST_DEFAULT_PAGE,
      pageSize: SUBMISSION_LIST_DEFAULT_PAGE_SIZE,
    });
    appendSubmissionListFilters(params, request);

    const endpoint = buildEndpointWithQuery(
      `/forms/${validateFormIdResult.value}/submissions`,
      params,
    );

    return this.endatix.get<ListSubmissionsResponse>(endpoint);
  }

  async createAccessToken(
    request: CreateSubmissionAccessTokenRequest,
  ): Promise<ApiResult<CreateSubmissionAccessTokenResponse>> {
    const validateFormIdResult = validateEndatixId(request.formId, "formId");
    if (Result.isError(validateFormIdResult)) {
      return ApiResult.validationError(validateFormIdResult.message);
    }

    const validateSubmissionIdResult = validateEndatixId(
      request.submissionId,
      "submissionId",
    );
    if (Result.isError(validateSubmissionIdResult)) {
      return ApiResult.validationError(validateSubmissionIdResult.message);
    }

    return this.endatix.post<CreateSubmissionAccessTokenResponse>(
      `/forms/${validateFormIdResult.value}/submissions/${validateSubmissionIdResult.value}/access-token`,
      {
        expiryMinutes: request.expiryMinutes,
        permissions: request.permissions,
      },
    );
  }

  /**
   * Soft-deletes a submission for a form.
   */
  /** Reads one submission of the form with the client's credential. */
  async get(
    formId: string,
    submissionId: string,
  ): Promise<ApiResult<Submission>> {
    const formIdResult = validateEndatixId(formId, "formId");
    if (Result.isError(formIdResult)) {
      return ApiResult.validationError(formIdResult.message);
    }
    const submissionIdResult = validateEndatixId(submissionId, "submissionId");
    if (Result.isError(submissionIdResult)) {
      return ApiResult.validationError(submissionIdResult.message);
    }
    return this.endatix.get<Submission>(
      `/forms/${formIdResult.value}/submissions/${submissionIdResult.value}`,
    );
  }

  async delete(
    formId: string,
    submissionId: string,
  ): Promise<ApiResult<string>> {
    const validateFormIdResult = validateEndatixId(formId, "formId");
    if (Result.isError(validateFormIdResult)) {
      return ApiResult.validationError(validateFormIdResult.message);
    }

    const validateSubmissionIdResult = validateEndatixId(
      submissionId,
      "submissionId",
    );
    if (Result.isError(validateSubmissionIdResult)) {
      return ApiResult.validationError(validateSubmissionIdResult.message);
    }

    return this.endatix.delete<string>(
      `/forms/${validateFormIdResult.value}/submissions/${validateSubmissionIdResult.value}`,
    );
  }

  /**
   * Creates a completed test submission from `data`, without a submitter. Needs
   * `submissions.create.onbehalf` and `forms.test`.
   */
  async createTest(
    formId: string,
    data: Record<string, unknown>,
  ): Promise<ApiResult<Submission>> {
    const validFormId = validateEndatixId(formId, "formId");
    if (Result.isError(validFormId)) {
      return ApiResult.validationError(validFormId.message);
    }
    return this.endatix.post<Submission>(
      `/forms/${validFormId.value}/submissions/onbehalf`,
      { jsonData: JSON.stringify(data), isComplete: true, isTest: true },
    );
  }

  /**
   * Marks a submission as test or as real. Marking as real is a 409
   * `submission_exists` (`existingId`) when the submitter already has a real one.
   */
  async setTest(
    formId: string,
    submissionId: string,
    isTest: boolean,
  ): Promise<ApiResult<Submission>> {
    const path = submissionPath(formId, submissionId);
    if (Result.isError(path)) return ApiResult.validationError(path.message);

    return this.endatix.patch<Submission>(`${path.value}/test`, { isTest });
  }

  /**
   * Deletes every test submission of a form. Needs `forms.test` and `submissions.delete`.
   */
  async deleteTests(
    formId: string,
  ): Promise<ApiResult<DeleteTestSubmissionsResponse>> {
    const validateFormIdResult = validateEndatixId(formId, "formId");
    if (Result.isError(validateFormIdResult)) {
      return ApiResult.validationError(validateFormIdResult.message);
    }

    return this.endatix.post<DeleteTestSubmissionsResponse>(
      `/forms/${validateFormIdResult.value}/submissions/test/delete`,
      {},
    );
  }
}

/** `/forms/{formId}/submissions/{submissionId}`, once both ids are valid. */
function submissionPath(formId: string, submissionId: string): Result<string> {
  const validFormId = validateEndatixId(formId, "formId");
  if (Result.isError(validFormId)) return validFormId;
  const validSubmissionId = validateEndatixId(submissionId, "submissionId");
  if (Result.isError(validSubmissionId)) return validSubmissionId;
  return Result.success(
    `/forms/${validFormId.value}/submissions/${validSubmissionId.value}`,
  );
}
