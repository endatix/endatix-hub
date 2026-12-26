import { ApiResult } from "@/lib/endatix-api";
import { ApiErrorType } from "@/lib/endatix-api/shared/api-result";

/** What the server lacks. After a Submit whose answer was lost, nobody can tell. */
export type UnsavedAnswers = "none" | "unsaved" | "maybeSubmitted";

type Save = {
  jsonData?: string;
  isComplete?: boolean;
  collectionOutcome?: string;
};

type Sent = { formId: string; maybeSubmitted: boolean };

/** The latest answers that no save has confirmed yet; each save holds all answers so far. */
export class UnconfirmedAnswers {
  private latest?: Sent;

  /** Call it before the save is sent or dropped. The returned function takes the save's result. */
  public track(formId: string, data: Save) {
    // Only variables and the language: no answer of the respondent.
    if (data.jsonData === undefined) return () => {};

    const sent: Sent = {
      formId,
      maybeSubmitted: this.of(formId) === "maybeSubmitted",
    };
    this.latest = sent;
    return (result: ApiResult<unknown>) => {
      if (ApiResult.isSuccess(result)) {
        if (this.latest === sent) this.latest = undefined;
      } else if (isSubmit(data) && mayHaveArrived(result)) {
        sent.maybeSubmitted = true;
      }
    };
  }

  /** The page that sent them is closed. */
  public forget(formId: string): void {
    if (this.latest?.formId === formId) this.latest = undefined;
  }

  public of(formId: string): UnsavedAnswers {
    if (this.latest?.formId !== formId) return "none";
    return this.latest.maybeSubmitted ? "maybeSubmitted" : "unsaved";
  }
}

const isSubmit = ({ isComplete, collectionOutcome }: Save) =>
  isComplete === true || collectionOutcome !== undefined;

/** The server may have stored the save: it was sent, and no answer says otherwise. */
function mayHaveArrived(result: ApiResult<unknown>): boolean {
  if (!ApiResult.isError(result)) return false;
  const { type, details } = result.error;
  return (
    type === ApiErrorType.ServerError ||
    type === ApiErrorType.JsonParseError ||
    (type === ApiErrorType.NetworkError && !details?.isUnsent)
  );
}
