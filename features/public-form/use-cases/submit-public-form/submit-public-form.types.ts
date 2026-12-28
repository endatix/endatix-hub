// constants, not the barrel: the barrel loads survey-core and registers the trigger class.
import { SCREEN_OUT_OUTCOME } from "@/lib/survey-features/screen-out/constants";
import { ShownResponseSchema } from "@/features/public-form/application/shown-response";
import { z } from "zod";

const SubmissionDataSchema = z.object({
  isComplete: z.boolean().optional(),
  jsonData: z.string().optional(),
  currentPage: z.number().optional(),
  metadata: z.string().optional(),
  reCaptchaToken: z.string().optional(),
  collectionOutcome: z.literal(SCREEN_OUT_OUTCOME).optional(),
});

export const SubmitPublicFormRequestSchema = z.object({
  submissionData: SubmissionDataSchema,
  urlToken: z.string().optional(),
  /** `null`: the page shows no response. A page from before this field leaves it out. */
  shown: ShownResponseSchema.nullish(),
});

export type SubmitPublicFormRequest = z.infer<
  typeof SubmitPublicFormRequestSchema
>;
