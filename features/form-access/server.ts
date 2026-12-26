/** Server-only form-access API (uses next/headers via cookie gate resolution). */
export type {
  HubStorageScope,
  FormStorageAccess,
  FormStorageGateInput,
  FormStorageTokenType,
} from "./types";
export type {
  HubReadUrlsRequestBody,
  PublicReadUrlsRequestBody,
} from "./parse/parse-read-urls-body";
export { isFormStorageTokenType } from "./types";
export { PublicFormPermissions } from "./domain/public-form-permissions";
export {
  createFormStorageGateService,
  type FormStorageAuthorizeOptions,
  type FormStorageGateContext,
  type IFormStorageGateService,
} from "./authorize/form-storage-gate.factory";
export { authorizeFormStorageAccess } from "./authorize/authorize-form-storage-access";
export { assertPublicObjectAccess } from "./assert-path/assert-public-object-access";
export {
  assertAuthoredContentImage,
  loadAuthoredContentImages,
} from "./assert-path/assert-authored-content-image";
export { assertHubObjectAccess } from "./assert-path/assert-hub-object-access";
export {
  ContentItemReadError,
  createHubContentAccess,
  type ContentItem,
  type HubContentAccess,
} from "./authorize/hub-content-access";
export {
  parseHubReadUrlsBody,
  parsePublicReadUrlsBody,
} from "./parse/parse-read-urls-body";
export { resolvePublicStorageGate } from "./parse/resolve-public-storage-gate";
export {
  resolvePublicReadGate,
  type PublicReadGateRequest,
} from "./authorize/resolve-public-read-gate";
export { createFormAccessToken } from "./authorize/create-form-access-token";
export { resolveStorageGateInput } from "./parse/resolve-gate-from-request";
export type { ResolveStorageGateInputOptions } from "./parse/resolve-gate-from-request";
export {
  formAccessForbidden,
  isFormAccessForbiddenResult,
} from "./http/form-access-result";
export { mapGateResultToResponse } from "./http/map-gate-result-to-response";
