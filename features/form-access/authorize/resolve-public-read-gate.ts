import type { Session } from "next-auth";
import type { Result } from "@/lib/result";
import type { FormStorageGateInput } from "../types";
import { resolvePublicStorageGate } from "../parse/resolve-public-storage-gate";
import { resolveAuthoredImageGate } from "./resolve-authored-image-gate";

/** A parsed public read-urls batch: its gate fields and whether it reads authored rich-text images. */
export interface PublicReadGateRequest {
  gate: FormStorageGateInput;
  richTextImages?: true;
}

/** The gate for a public read-urls batch: authored rich-text images use the authored-image gate. */
export function resolvePublicReadGate(
  request: PublicReadGateRequest,
  session: Session | null,
): Promise<Result<FormStorageGateInput>> {
  return request.richTextImages
    ? resolveAuthoredImageGate(request.gate, session)
    : resolvePublicStorageGate(request.gate, session);
}
