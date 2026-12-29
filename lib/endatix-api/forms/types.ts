import type {
  AuditDateFilters,
  IPagedRequest,
  SortRequest,
} from "../shared/types";

export type FormListSortBy = "name" | "createdAt" | "modifiedAt";

export interface FormsListRequest
  extends IPagedRequest, SortRequest<FormListSortBy>, AuditDateFilters {
  search?: string;
  isEnabled?: boolean;
  isPublic?: boolean;
  /** `true`: published at least once, closed ones too. `false`: never published. Older APIs ignore it. */
  isPublished?: boolean;
  /** Advanced filter expression when typed fields are not sufficient. */
  filter?: string;
  folderId?: string;
  themeId?: string;
  /** Computed: maps to filter folderId:null for unassigned forms. */
  unassignedOnly?: boolean;
}

export interface UpdateFormRequest {
  name?: string;
  isEnabled?: boolean;
  isPublic?: boolean;
  limitOnePerUser?: boolean;
  submissionTokenExpiryHours?: number | null;
  clearSubmissionTokenExpiryHours?: boolean;
  metadata?: string | null;
  themeId?: string | null;
  webHookSettingsJson?: string;
  folderId?: string | null;
  clearFolderId?: boolean;
}

/** Optional body for POST /public/forms/{formId}/access-tokens. */
export interface CreateFormAccessTokenRequest {
  token?: string;
  tokenType?: "AccessToken" | "SubmissionToken";
}

export interface FormAccessTokenResponse {
  token: string;
  expiresAtUtc: string;
}

/** Query for GET /public/forms/{formId}/access. */
export interface GetPublicFormAccessRequest {
  token?: string;
  tokenType?: "AccessToken" | "SubmissionToken";
  acceptLanguage?: string;
}

/** Response from GET /public/forms/{formId}/access. */
export interface PublicFormAccessResponse {
  formId: string;
  submissionId: string | null;
  formPermissions: string[];
  submissionPermissions: string[];
  limitOnePerUser: boolean;
  hasUserSubmitted: boolean;
  canStartNewSubmission: boolean;
  isRespondentTestMode: boolean;
  cachedAt: string;
  expiresAt: string;
  eTag: string;
}
export interface FormPdfSettings {
  version: string;
  pdf: { usesFormTheme: boolean };
}
