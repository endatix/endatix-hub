"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { refreshOnTermsRefusal } from "@/features/legal/agree-terms/refresh-on-terms-refusal.server";
import { isTermsVersionNumber } from "@/features/legal/shared/terms-result";
import { readPublicEndatixEnv } from "@/features/config/client-endatix-config";
import { EndatixApi } from "@/lib/endatix-api";
import { saasManagementFlag } from "@/lib/feature-flags/flags";
import { Result } from "@/lib/result";
import { toResult } from "@/lib/result/map-api-result-to-result";
import { getStringFormValue } from "@/lib/utils/form-data-utils";
import { ServerActionState } from "@/lib/utils/zod-error-utils";

/** Matches the API allowlist. Longer values are dropped, not rejected. */
const POSTHOG_ID_MAX_LENGTH = 200;

function boundedPostHogId(formData: FormData, key: string): string {
  const value = getStringFormValue(formData, key).trim();
  return value.length <= POSTHOG_ID_MAX_LENGTH ? value : "";
}

/** The ticked Terms box's version, absent when the form showed no box. */
function acceptedTerms(formData: FormData): { acceptedTermsNumber?: number } {
  const number = Number(getStringFormValue(formData, "acceptedTermsNumber"));
  return isTermsVersionNumber(number) ? { acceptedTermsNumber: number } : {};
}

const GENERIC_SUCCESS_MESSAGE =
  "A person reviews every request. If yours is accepted, we will email you an invitation to set up your account.";

const signupRequestSchema = z.object({
  email: z
    .string()
    .trim()
    .pipe(z.email({ error: "Enter a valid email address." })),
  companyName: z
    .string()
    .trim()
    .transform((value) => value || null),
});

type SignupRequestData = {
  email?: string;
  companyName?: string;
};

export type SignupRequestActionState = ServerActionState<SignupRequestData>;

export async function submitSignupRequestAction(
  _prevState: SignupRequestActionState,
  formData: FormData,
): Promise<SignupRequestActionState> {
  if (!(await saasManagementFlag())) {
    return ServerActionState.fromFailure(
      "Signup is not enabled for this environment.",
    );
  }

  if (getStringFormValue(formData, "website").trim().length > 0) {
    return { isSuccess: true, message: GENERIC_SUCCESS_MESSAGE };
  }

  const rawData: SignupRequestData = {
    email: getStringFormValue(formData, "email"),
    companyName: getStringFormValue(formData, "companyName"),
  };

  const validated = signupRequestSchema.safeParse(rawData);
  if (!validated.success) {
    return ServerActionState.fromZodError(validated.error, rawData);
  }

  const posthogEnabled = readPublicEndatixEnv().posthogProjectToken.length > 0;
  const postHogDistinctId = boundedPostHogId(formData, "postHogDistinctId");
  const postHogSessionId = boundedPostHogId(formData, "postHogSessionId");

  const api = new EndatixApi();
  const userAgent = (await headers()).get("user-agent") ?? undefined;
  const result = toResult(
    await api.signupRequests.create(
      {
        ...validated.data,
        ...acceptedTerms(formData),
        ...(posthogEnabled && postHogDistinctId ? { postHogDistinctId } : {}),
        ...(posthogEnabled && postHogSessionId ? { postHogSessionId } : {}),
      },
      userAgent,
    ),
    {
      fallbackMessage: "We could not submit your request. Please try again.",
      preferredFields: ["email"],
      logMessage: "Failed to submit signup request.",
      loggerName: "tenants.signup-request",
    },
  );

  if (Result.isSuccess(result)) {
    return {
      isSuccess: true,
      message: result.value.message || GENERIC_SUCCESS_MESSAGE,
    };
  }

  const failure = ServerActionState.fromFailure(result, rawData);
  const termsMessage = refreshOnTermsRefusal(result);
  return termsMessage ? { ...failure, message: termsMessage } : failure;
}
