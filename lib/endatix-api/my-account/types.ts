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
}

export interface UpdateHubGuideRequest {
  seenEdition?: number;
}
