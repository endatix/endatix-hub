export type FormStorageTokenType = "AccessToken" | "SubmissionToken";

export function isFormStorageTokenType(
  value: string,
): value is FormStorageTokenType {
  return value === "AccessToken" || value === "SubmissionToken";
}

/** Only the server can mark a token as coming from an optional resume cookie. */
export const optionalPartialCookie = Symbol("optionalPartialCookie");

/** A token of one response, and how the API reads it. */
export interface ResponseToken {
  token: string;
  tokenType: FormStorageTokenType;
}

/** The response a signed-in reader has open: it adds its version's images and grants nothing else. */
export const ownResponse = Symbol("ownResponse");

/** Gate input resolved from the request body and optional submission cookie. */
export interface FormStorageGateInput {
  [optionalPartialCookie]?: true;
  [ownResponse]?: ResponseToken;
  formId: string;
  submissionId?: string;
  token?: string;
  tokenType?: FormStorageTokenType;
}

/** The gate could not read the form definition; the cause is kept for logging. */
export interface FormDefinitionLoadFailure {
  loadError: unknown;
}

/** Resolved storage permissions for public-form storage routes. */
export interface FormStorageAccess {
  /**
   * The form definition that authorizes a rich-text read, set by every strategy when the gate
   * runs `withDefinition`. Null means an expected snapshot was missing.
   */
  definitionJson?: string | null | FormDefinitionLoadFailure;
  /** The version the reader's own response was started on; its links count besides the definition's. */
  startedDefinitionJson?: string;
  /** The theme the same definition carries (`themeModel`); its links count as authored content too. */
  themeJson?: string | null;
  formId: string;
  submissionId?: string;
  isPublicForm: boolean;
  canViewFiles: boolean;
  canUploadFiles: boolean;
  canDeleteFiles: boolean;
}

export type HubStorageScope = {
  formId?: string;
  templateId?: string;
  submissionId?: string;
};
