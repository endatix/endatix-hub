import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  checkResponse,
  shownResponseOf,
  stateAfterSave,
  type FirstOpen,
  type ResponseEnd,
  type ResponsePage,
} from "@/features/public-form/application/response-end";
import {
  heldResponseLoaded,
  loadHeldResponse,
} from "@/features/public-form/application/load-held-response";
import {
  submissionQueue,
  type UnsavedAnswers,
} from "@/features/public-form/application/submission-queue";
import type { SubmissionOperation } from "@/features/public-form/application/submit-form-operation";
import { openPublicForm } from "@/features/public-form/application/open-public-form";
import { ApiResult, type Submission } from "@/lib/endatix-api";
import type { FormRuntimeContextValue } from "@/lib/form-runtime/form-runtime.context";

export type EndedResponse = {
  end: ResponseEnd;
  unsaved: UnsavedAnswers;
  /** The person answers through their own link, which starts no other response. */
  isPersonalLink: boolean;
};

type ResponsePageOptions = {
  formRuntime: FormRuntimeContextValue;
  /** A link's or a test's token that the saves go with instead of the cookie's. */
  runtimeToken?: string;
  submission?: Submission;
};

/** SurveyJS takes in a text once its field loses the focus, which it never hears of when the field is removed. */
function commitFocusedText(): void {
  if (document.activeElement instanceof HTMLElement) {
    document.activeElement.blur();
  }
}

/**
 * Asks once whether the browser sends the response's cookie back. For a response that a save made: when
 * its cookie expired before the next save, that save would start another one. Not for an open: nothing is
 * lost with it, and the reply for another form opened at the same moment may still overwrite the cookie.
 */
function useAskWhetherKept(
  { stateRef, updateState }: FormRuntimeContextValue,
  getShown: ResponsePage["getShown"],
) {
  return useCallback(async () => {
    const shown = getShown();
    if (!shown || shown.isKept) return;

    const { isKept } = await checkResponse(stateRef.current.formId, shown);
    if (isKept && getShown()?.submissionId === shown.submissionId) {
      updateState({ isResponseKept: true });
    }
  }, [getShown, stateRef, updateState]);
}

/** The person has pressed a button and waits; without an answer the page loads as the button says. */
const CHECK_BEFORE_LOAD_TIMEOUT_MS = 5_000;

/** A Submit whose answer was lost is settled once the response is known to be finished. */
const unsavedOf = ({ end, unsaved }: EndedResponse): UnsavedAnswers =>
  end === "finished" && unsaved === "maybeSubmitted" ? "none" : unsaved;

/** The page shows only "Loading..." until then. */
const OPEN_TIMEOUT_MS = 15_000;

async function openNow(
  formId: string,
  { getShown, onSaved }: Pick<ResponsePage, "getShown" | "onSaved">,
): Promise<FirstOpen> {
  const opened = await openPublicForm(
    formId,
    undefined,
    undefined,
    AbortSignal.timeout(OPEN_TIMEOUT_MS),
  );
  if (!ApiResult.isSuccess(opened)) return "failed";

  onSaved(opened.data, true);
  if (!opened.data.isKept) return "new";
  // The page takes in the held response, unless it loads again to show it.
  return getShown() ? "held" : "reloading";
}

/** Opens the response before the survey shows; one request, however often it is asked for. */
function useOpenFirst(
  { stateRef }: FormRuntimeContextValue,
  getShown: ResponsePage["getShown"],
  onSaved: ResponsePage["onSaved"],
) {
  const openingRef = useRef<Promise<FirstOpen>>(undefined);
  const isOpenedRef = useRef(false);
  const openFirst = useCallback(async () => {
    openingRef.current ??= openNow(stateRef.current.formId, {
      getShown,
      onSaved,
    });
    const opened = await openingRef.current;
    isOpenedRef.current = opened !== "failed";
    return opened;
  }, [stateRef, getShown, onSaved]);
  const isOpened = useCallback(() => isOpenedRef.current, []);
  return { openFirst, isOpened };
}

/** The response this page shows, and whether it can still be continued. */
export function useResponsePage({
  formRuntime,
  runtimeToken,
  submission,
}: ResponsePageOptions) {
  const { stateRef, updateState } = formRuntime;
  const [ended, setEnded] = useState<EndedResponse>();
  const isEndedRef = useRef(false);
  const [isReloading, setIsReloading] = useState(false);
  const isPersonalLink = Boolean(!runtimeToken && submission?.personalization);

  const getShown = useCallback(
    () => shownResponseOf(stateRef.current, runtimeToken),
    [stateRef, runtimeToken],
  );
  const askWhetherKept = useAskWhetherKept(formRuntime, getShown);
  const onSaved = useCallback(
    (
      saved: Pick<SubmissionOperation, "submissionId" | "isKept">,
      isOpen?: boolean,
    ) => {
      const { formId, submissionId } = stateRef.current;
      const isMade = !isOpen && submissionId !== saved.submissionId;
      const isAnother = !submissionId && saved.isKept === true;
      if (isAnother && loadHeldResponse(formId)) {
        submissionQueue.clear();
        setIsReloading(true);
        return;
      }

      updateState(stateAfterSave(stateRef.current, saved));
      if (isMade) void askWhetherKept();
    },
    [stateRef, updateState, askWhetherKept],
  );
  const { openFirst, isOpened } = useOpenFirst(formRuntime, getShown, onSaved);
  useEffect(() => {
    if (submission) heldResponseLoaded(stateRef.current.formId);
  }, [submission, stateRef]);
  useEffect(() => {
    const { formId } = stateRef.current;
    return () => submissionQueue.forgetUnsavedAnswers(formId);
  }, [stateRef]);
  const onEnded = useCallback(
    (end: ResponseEnd) => {
      isEndedRef.current = true;
      commitFocusedText();
      const unsaved = submissionQueue.unsavedAnswers(stateRef.current.formId);
      // A link has one response, so whatever ended it on this page, the person needs their link again.
      const shown = isPersonalLink && end !== "finished" ? "linkStopped" : end;
      setEnded((first) => ({
        end: first?.end ?? shown,
        unsaved,
        isPersonalLink,
      }));
    },
    [stateRef, isPersonalLink],
  );

  /** Asks before a page load that a button offers: the link may have been opened while the button was there. */
  const endIfReplacedByLink = useCallback(async () => {
    const shown = getShown();
    if (!shown) return false;

    const { end } = await checkResponse(
      stateRef.current.formId,
      shown,
      AbortSignal.timeout(CHECK_BEFORE_LOAD_TIMEOUT_MS),
    );
    if (end !== "replacedByLink") return false;
    setEnded(
      (before) => before && { ...before, end, unsaved: unsavedOf(before) },
    );
    return true;
  }, [getShown, stateRef]);

  const page: ResponsePage = useMemo(
    () => ({
      getShown,
      onSaved,
      // Such a page keeps its own message: loading it again would open the same ended response.
      onEnded: runtimeToken ? undefined : onEnded,
      isEnded: () => isEndedRef.current,
      openFirst,
      isOpened,
    }),
    [getShown, onSaved, onEnded, runtimeToken, openFirst, isOpened],
  );
  return { page, ended, isReloading, endIfReplacedByLink };
}
