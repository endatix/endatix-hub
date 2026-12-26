import type { Session } from "next-auth";
import { Result } from "@/lib/result";
import { readResponseToken } from "../parse/read-response-token";
import { ownResponse, type FormStorageGateInput } from "../types";
import { resolvePublicStorageGate } from "../parse/resolve-public-storage-gate";
import { resolveAuthoredImageGate } from "./resolve-authored-image-gate";

/** A parsed public read-urls batch: its gate fields and whether it reads authored rich-text images. */
export interface PublicReadGateRequest {
  gate: FormStorageGateInput;
  richTextImages?: true;
}

/**
 * The gate for a public read-urls batch: authored rich-text images use the authored-image gate. A
 * signed-in viewer's cookie never decides the access; it only names the version they started.
 */
export async function resolvePublicReadGate(
  request: PublicReadGateRequest,
  session: Session | null,
): Promise<Result<FormStorageGateInput>> {
  const result = await (request.richTextImages
    ? resolveAuthoredImageGate(request.gate, session)
    : resolvePublicStorageGate(request.gate, session));
  if (Result.isError(result) || !session?.accessToken || result.value.token) {
    return result;
  }
  const response = await readResponseToken(result.value.formId);
  return Result.success({ ...result.value, [ownResponse]: response });
}
