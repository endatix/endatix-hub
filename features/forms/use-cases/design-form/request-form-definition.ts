import type {
  DefineFormRequest,
  DefineFormResponse,
} from "@/lib/endatix-api/agents/types";
import { withBasePath } from "@/lib/hosting";
import { Result } from "@/lib/result";

const DEFINE_FORM_PATH = withBasePath("/api/hub/v0/assistant/define-form");
const NO_ANSWER = "The assistant did not answer. Try again.";

/** Asks the assistant for a survey, beside the designer's own saves. */
export async function requestFormDefinition(
  request: DefineFormRequest,
): Promise<Result<DefineFormResponse>> {
  try {
    const response = await fetch(DEFINE_FORM_PATH, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(request),
    });
    const body = await response.json();
    return response.ok
      ? Result.success(body)
      : Result.error(body.detail ?? NO_ANSWER);
  } catch {
    return Result.error(NO_ANSWER);
  }
}
