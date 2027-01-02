import { cache } from "react";
import { EndatixApi } from "@/lib/endatix-api";
import type { LegalDocumentKind } from "@/lib/endatix-api/legal/types";

/** The published version as the API answers it, read once per request. */
export const readPublished = cache((kind: LegalDocumentKind) =>
  new EndatixApi().legal.getPublished(kind),
);
