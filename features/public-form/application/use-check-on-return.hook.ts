import { useEffect, type RefObject } from "react";
import { checkResponse, type ResponseEnd } from "./response-end";
import type { ShownResponse } from "./shown-response";

const MIN_INTERVAL_MS = 60_000;

type CheckOnReturn = {
  formId: string;
  getShown: () => ShownResponse | undefined;
  /** The survey is being completed, or is complete. */
  isCompletingRef: RefObject<boolean>;
  waitForInFlightPartial: () => Promise<void>;
  /** Absent when the page has nothing to show for an ended response: no check runs. */
  onEnded?: (end: ResponseEnd, hasUnsavedAnswers: boolean) => void;
};

/**
 * Checks the response when the person returns to the page, at most once a minute and never on a timer.
 * `online` is there for a computer that wakes: the check it starts with often has no connection yet.
 */
export function useCheckOnReturn({
  formId,
  getShown,
  isCompletingRef,
  waitForInFlightPartial,
  onEnded,
}: CheckOnReturn): void {
  useEffect(() => {
    if (!onEnded) {
      return;
    }

    let isActive = true;
    // The page load read the response.
    let checkedAt = Date.now();

    const canCheck = () =>
      document.visibilityState === "visible" &&
      !isCompletingRef.current &&
      getShown() !== undefined &&
      Date.now() - checkedAt >= MIN_INTERVAL_MS;

    const check = async () => {
      if (!canCheck()) {
        return;
      }

      checkedAt = Date.now();
      await waitForInFlightPartial();
      const shown = getShown();
      if (!shown) {
        return;
      }

      const { end, isUnreachable } = await checkResponse(formId, shown);
      if (isUnreachable) {
        checkedAt = 0;
      }

      // The person may have finished meanwhile, which also ends the response.
      const isStillShown =
        isActive &&
        !isCompletingRef.current &&
        getShown()?.submissionId === shown.submissionId;
      if (end && isStillShown) {
        onEnded(end, false);
      }
    };

    const handleReturn = () => void check();
    document.addEventListener("visibilitychange", handleReturn);
    window.addEventListener("focus", handleReturn);
    window.addEventListener("online", handleReturn);

    return () => {
      isActive = false;
      document.removeEventListener("visibilitychange", handleReturn);
      window.removeEventListener("focus", handleReturn);
      window.removeEventListener("online", handleReturn);
    };
  }, [formId, getShown, isCompletingRef, waitForInFlightPartial, onEnded]);
}
