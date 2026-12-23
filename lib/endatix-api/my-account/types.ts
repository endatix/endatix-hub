import { z } from "zod";
import { PasswordSchema } from "../types";

export const ChangePasswordRequestSchema = z
  .object({
    currentPassword: z.string().nonempty(),
    newPassword: PasswordSchema,
    confirmPassword: z.string().nonempty(),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

export type ChangePasswordRequest = z.infer<typeof ChangePasswordRequestSchema>;

export interface HubGuideResponse {
  /** 0: had an account before the first edition. Null: a new person, nothing recorded yet. */
  seenEdition: number | null;
  /** The first steps the person may do, in order. Null once put away; left out by an older API. */
  checklist?: HubGuideStepResponse[] | null;
}

export interface HubGuideStepResponse {
  step: string;
  /** Whether the organization has done it, whoever did. */
  done: boolean;
  /** For `AddResponse`: the newest published form that is switched on, when there is one. */
  formId?: string | null;
}

export interface UpdateHubGuideRequest {
  seenEdition?: number;
  checklistDismissed?: boolean;
}
