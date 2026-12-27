import { useEffect, useRef } from "react";

import {
  hasTokenPermission,
  isAccessToken,
  TokenPermission,
} from "@/lib/utils";

import type { ResponsePage } from "../response-end";
import { submissionQueue } from "./submission-queue";

export type RecordOpen = {
  formId: string;
  urlToken: string | undefined;
  /** The survey shows: its model loaded without error. */
  isReady: boolean;
  page: ResponsePage;
};

/**
 * Records the respondent's open once per page view, when the survey shows and before any save, so
 * the submission's time starts there. The API marks a test submission on create, as it does for a
 * first save. A completed or closed submission never mounts the survey, so it records nothing.
 * An edit link (an access token without `submit`) records nothing either: the API refuses the open
 * for a token without the `submit` permission.
 */
export function useRecordOpen({
  formId,
  urlToken,
  isReady,
  page,
}: RecordOpen): void {
  const recordedRef = useRef(false);
  useEffect(() => {
    if (recordedRef.current || !isReady || !canOpen(urlToken)) {
      return;
    }

    recordedRef.current = true;
    if (page.isOpened?.()) return;
    submissionQueue.enqueueOpen({ formId, urlToken, page });
  }, [formId, urlToken, isReady, page]);
}

/** No token (the cookie's) or a submission token can open; an access token needs `submit`. */
function canOpen(urlToken: string | undefined): boolean {
  return (
    !urlToken ||
    !isAccessToken(urlToken) ||
    hasTokenPermission(urlToken, TokenPermission.Submit)
  );
}
