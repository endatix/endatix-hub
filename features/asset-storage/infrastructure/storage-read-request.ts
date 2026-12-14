import {
  isFormStorageTokenType,
  type FormStorageTokenType,
} from "@/features/form-access";
import type { StorageReadRuntime } from "./storage-read-runtime";

/** The read-urls body field a batch asks under: `richTextImages` asks for definition-checked authored images. */
export type StorageReadRequestType = "urls" | "richTextImages";

/** Request body for public storage read-urls: the gate fields and one read target list. */
export type PublicStorageReadUrlsRequestBody = PublicStorageGateRequestBody &
  ({ urls: string[] } | { richTextImages: string[] });

/** Request body for hub storage read-urls. */
export interface HubStorageReadUrlsRequestBody {
  urls: string[];
  formId?: string;
  templateId?: string;
  submissionId?: string;
}

/** Builds the request body for public storage read-urls; a rich-text batch sends `richTextImages`. */
export function buildPublicStorageReadUrlsBody(
  urls: string[],
  runtime: StorageReadRuntime,
  type: StorageReadRequestType = "urls",
): PublicStorageReadUrlsRequestBody {
  if (!runtime.formId) {
    throw new Error("formId is required for public storage read-urls");
  }

  const gate = buildPublicStorageGateBody({ formId: runtime.formId }, runtime);
  return type === "richTextImages"
    ? { ...gate, richTextImages: urls }
    : { ...gate, urls };
}

/** Builds the request body for hub storage read-urls; the Hub policy has no rich-text request type. */
export function buildHubStorageReadUrlsBody(
  urls: string[],
  runtime: StorageReadRuntime,
): HubStorageReadUrlsRequestBody {
  return {
    urls,
    ...(runtime.formId ? { formId: runtime.formId } : {}),
    ...(runtime.templateId ? { templateId: runtime.templateId } : {}),
    ...(runtime.submissionId ? { submissionId: runtime.submissionId } : {}),
  };
}

/** Request body for public storage gate. */
export interface PublicStorageGateRequestBody {
  formId: string;
  submissionId?: string;
  token?: string;
  tokenType?: FormStorageTokenType;
}

/** Gate fields for public storage mutations (upload/delete) aligned with read-urls. */
export function buildPublicStorageGateBody(
  base: { formId: string; submissionId?: string },
  runtime: StorageReadRuntime | null | undefined,
): PublicStorageGateRequestBody {
  const submissionId = base.submissionId ?? runtime?.submissionId;

  return {
    formId: base.formId,
    ...(submissionId ? { submissionId } : {}),
    ...(runtime?.token
      ? {
          token: runtime.token,
          ...(runtime.tokenType && isFormStorageTokenType(runtime.tokenType)
            ? { tokenType: runtime.tokenType }
            : {}),
        }
      : {}),
  };
}
