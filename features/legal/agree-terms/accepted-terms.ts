import { getStringFormValue } from "@/lib/utils/form-data-utils";
import { isTermsVersionNumber } from "../shared/terms-result";

/** The ticked Terms box's version, absent when the form showed no box. */
export function acceptedTermsOf(formData: FormData): {
  acceptedTermsNumber?: number;
} {
  const number = Number(getStringFormValue(formData, "acceptedTermsNumber"));
  return isTermsVersionNumber(number) ? { acceptedTermsNumber: number } : {};
}
