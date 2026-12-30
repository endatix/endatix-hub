import { z } from "zod";
import {
  isDecimalDigitString,
  isFormVersion,
} from "@/lib/utils/type-validators";
import { openEnum } from "../shared/open-enum";
import { draftTokenSchema } from "./draft-observation";
import { formCheckFindingSchema, formCheckReportSchema } from "./draft-types";

const int64Schema = z.string().refine(isDecimalDigitString);

/** A publication check's finding. A warning that needs acknowledgement carries the `reviewToken` a publish sends back. */
export const publicationFindingSchema = formCheckFindingSchema.extend({
  reviewToken: z.string().nullish(),
});

export type PublicationFinding = z.infer<typeof publicationFindingSchema>;

/** The finding's code when the live form holds a change that the draft has not seen. */
export const LIVE_CHANGED_CODE = "draft/live-changed";

/** A publication or check run, as start, get and latest-check return it. It has ended once `completedAt` is set. */
export const formPublicationSchema = z.object({
  id: int64Schema,
  formId: int64Schema,
  draftVersion: z.string().refine(isFormVersion),
  baselineToken: draftTokenSchema.nullish(),
  mode: openEnum<"publish" | "check">(),
  status: openEnum<
    | "queued"
    | "checking"
    | "checked"
    | "refused"
    | "committing"
    | "published"
    | "completed"
    | "failed"
  >(),
  requestedAt: z.string(),
  committedAt: z.string().nullish(),
  completedAt: z.string().nullish(),
  definitionId: int64Schema.nullish(),
  definitionNumber: int64Schema.nullish(),
  outcome: openEnum<"published" | "unchanged">().nullish(),
  findings: formCheckReportSchema
    .extend({ findings: z.array(publicationFindingSchema) })
    .nullish(),
  failureReason: z.string().nullish(),
});

export type FormPublication = z.infer<typeof formPublicationSchema>;

/** A warning the author reviewed, copied from its finding. */
export interface AcknowledgedFindingProof {
  key: string;
  reviewToken: string;
}

/** The optional choices of a publish; a check run takes none of them. */
export interface PublishChoices {
  /** Responses already started finish on the version they started on: the only policy. */
  partials?: { policy: "keep_all" };
  acknowledgedFindingProofs?: readonly AcknowledgedFindingProof[];
  note?: string;
}

/**
 * Why a publication route answered 503. A busy one takes the same request again after `retryAfter` seconds.
 * An unconfirmed start may have been admitted; sending it again with the same draft version is safe. An unfinished
 * run answers 409 with its id (`runningPublicationId`), a draft that has moved on answers 412, and content already
 * live ends with outcome `unchanged`, without a second version.
 */
export type PublicationUnavailable =
  | { code: "publication_busy" | "draft_busy"; retryAfter?: number }
  | { code: "publication_unconfirmed" };
