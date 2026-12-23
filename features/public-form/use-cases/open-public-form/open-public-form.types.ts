import { z } from "zod";
import { ShownResponseSchema } from "@/features/public-form/application/shown-response";

export const OpenPublicFormRequestSchema = z.object({
  urlToken: z.string().optional(),
  shown: ShownResponseSchema.optional(),
});

export type OpenPublicFormRequest = z.infer<typeof OpenPublicFormRequestSchema>;
