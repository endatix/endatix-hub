import { refresh } from "next/cache";
import type { Error as ResultError } from "@/lib/result/result";
import { termsRefusalMessage } from "./terms-refusal";

/**
 * On a refusal over the Terms, refreshes the page from the action, so the form
 * shows the current box and text, and returns what to tell the visitor.
 */
export function refreshOnTermsRefusal(error: ResultError): string | null {
  const message = termsRefusalMessage(error);
  if (message) refresh();
  return message;
}
