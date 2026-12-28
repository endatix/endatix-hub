import type { FormRuntimeState } from "@/lib/form-runtime/form-runtime.context";
import { ApiResult } from "@/lib/endatix-api";
import { ERROR_CODE } from "@/lib/endatix-api/shared/error-codes";
import { withBasePath } from "@/lib/hosting";
import { FINISHED_BEFORE_LINK, REPLACED_BY_LINK } from "./replaced-by-link";
import type { ShownResponse } from "./shown-response";
import type { SubmissionOperation } from "./submit-form-operation";

/** Why the response on screen can't be continued. */
export type ResponseEnd =
  | "expired"
  | "finished"
  /** Finished, and a personal link was opened in this browser since: no other response can start here. */
  | "finishedBeforeLink"
  | "replaced"
  /** A personal link was opened in this browser since. Only that link continues its response. */
  | "replacedByLink"
  | "signIn"
  /** The personal link the page was opened with no longer opens the response. */
  | "linkStopped";

const ENDS: Readonly<Record<string, ResponseEnd>> = {
  [ERROR_CODE.SUBMISSION_TOKEN_INVALID]: "expired",
  [ERROR_CODE.SUBMISSION_ENDED]: "finished",
  [ERROR_CODE.SUBMISSION_REPLACED]: "replaced",
  [REPLACED_BY_LINK]: "replacedByLink",
  [FINISHED_BEFORE_LINK]: "finishedBeforeLink",
  [ERROR_CODE.SUBMISSION_SIGN_IN_REQUIRED]: "signIn",
  // The REFUSED_TOKEN_CODES, written out: importing the set here adds 13 to 16 KB to most Hub pages.
  [ERROR_CODE.INVALID_TOKEN]: "linkStopped",
  [ERROR_CODE.INVALID_ACCESS_TOKEN]: "linkStopped",
  [ERROR_CODE.TOKEN_EXPIRED]: "linkStopped",
  [ERROR_CODE.TOKEN_REVOKED]: "linkStopped",
};

export function responseEndOf(errorCode?: string): ResponseEnd | undefined {
  return errorCode ? ENDS[errorCode] : undefined;
}

export const isFinishedEnd = (end: ResponseEnd): boolean =>
  end === "finished" || end === "finishedBeforeLink";

/**
 * `held`: the browser already holds a response; `reloading`: the page loads again to show it; `failed`:
 * nothing is known to be opened.
 */
export type FirstOpen = "new" | "held" | "reloading" | "failed";

/** How the page takes part in a save: which response it shows, and what came of the save. */
export type ResponsePage = {
  /** Read when the save is sent: an open queued before it may only then have named the response. */
  getShown: () => ShownResponse | undefined;
  onSaved: (saved: SubmissionOperation, isOpen?: boolean) => void;
  /** Absent on a page opened with a token in its address or a test's token, which keeps its own message. */
  onEnded?: (end: ResponseEnd) => void;
  /** The response can't be continued: later saves are not sent. */
  isEnded?: () => boolean;
  /** Opens the response before the survey shows, once: kept answers may only fill in a new one. */
  openFirst?: () => Promise<FirstOpen>;
  /** `openFirst` opened it, so it needs no other open. */
  isOpened?: () => boolean;
};

/** A page opened with a link's token names its response by that token. */
export function shownResponseOf(
  state: FormRuntimeState,
  writeToken?: string,
): ShownResponse | undefined {
  if (state.token || writeToken || !state.submissionId) {
    return undefined;
  }

  return {
    submissionId: state.submissionId,
    isKept: state.isResponseKept === true,
  };
}

/** The runtime state after a save: only a request whose cookie held the response proves that it is kept. */
export function stateAfterSave(
  state: FormRuntimeState,
  saved: Pick<SubmissionOperation, "submissionId" | "isKept">,
): Partial<FormRuntimeState> {
  const wasKept =
    state.submissionId === saved.submissionId && state.isResponseKept === true;
  return {
    submissionId: saved.submissionId,
    isResponseKept: saved.isKept === true || wasKept,
  };
}

/** `unreachable` is worth asking again as soon as the connection is back. */
export type ResponseCheck = {
  end?: ResponseEnd;
  /** The browser sent the response's cookie. */
  isKept?: boolean;
  isUnreachable?: boolean;
};

/** Asks the Hub whether the response can still be continued. A failed check says nothing. */
export async function checkResponse(
  formId: string,
  shown: ShownResponse,
  signal?: AbortSignal,
): Promise<ResponseCheck> {
  const query = new URLSearchParams({
    submissionId: shown.submissionId,
    isKept: String(shown.isKept),
  });
  try {
    const response = await fetch(
      withBasePath(
        `/api/public/v0/forms/${encodeURIComponent(formId)}/submissions/state?${query}`,
      ),
      { cache: "no-store", signal },
    );
    if (!response.ok) return {};
    const { code, isKept } = (await response.json()) as {
      code?: string;
      isKept?: boolean;
    };
    return { end: responseEndOf(code), isKept };
  } catch {
    return { isUnreachable: true };
  }
}

/** Hands a refused save to the page. Returns false when the result is no such refusal, or the page takes none. */
export function endResponse(
  page: ResponsePage | undefined,
  result: ApiResult<unknown>,
): boolean {
  const end = ApiResult.isError(result)
    ? responseEndOf(result.error.errorCode)
    : undefined;
  if (!end || !page?.onEnded) {
    return false;
  }

  page.onEnded(end);
  return true;
}
