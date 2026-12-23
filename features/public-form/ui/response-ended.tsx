"use client";

import {
  PublicStatusPage,
  publicStatusClassNames,
} from "@/components/public-status/public-status-page";
import {
  hasUploads,
  keepAnswers,
} from "@/features/public-form/application/carried-answers";
import type { ResponseEnd } from "@/features/public-form/application/response-end";
import { reloadPage } from "@/lib/utils/reload-page";
import { CircleCheck, Clock, Copy, type LucideIcon } from "lucide-react";
import { useEffect, useRef } from "react";
import type { SurveyModel } from "survey-core";
import { respondentString, type HubStringKey } from "./respondent-strings";
import type { EndedResponse } from "./use-response-page.hook";

const SCREENS: Record<
  ResponseEnd,
  {
    icon: LucideIcon;
    title: HubStringKey;
    text: HubStringKey;
    action: HubStringKey;
  }
> = {
  expired: {
    icon: Clock,
    title: "hubResponseExpiredTitle",
    text: "hubResponseExpired",
    action: "hubStartNewResponse",
  },
  finished: {
    icon: CircleCheck,
    title: "hubResponseFinishedTitle",
    text: "hubResponseFinished",
    action: "hubStartNewResponse",
  },
  replaced: {
    icon: Copy,
    title: "hubResponseReplacedTitle",
    text: "hubResponseReplaced",
    action: "hubOpenCurrentResponse",
  },
};

type ResponseEndedProps = {
  formId: string;
  ended: EndedResponse;
  model: SurveyModel;
  isEmbed: boolean;
  /** The API counts unfinished responses too, so starting again may be refused. */
  limitOnePerUser: boolean;
  /** The person is on this page now, so the host may bring the screen into view. */
  onSeen: () => void;
};

/** Covers the form when its response can't be continued. Nothing starts until the person asks for it. */
export function ResponseEnded({
  formId,
  ended,
  model,
  isEmbed,
  limitOnePerUser,
  onSeen,
}: Readonly<ResponseEndedProps>) {
  const screenRef = useScreenFocus(onSeen);
  const { icon, title, text, action } = SCREENS[ended.end];
  const carriesAnswers = ended.end === "expired" && ended.hasUnsavedAnswers;

  const isLimited = limitOnePerUser && ended.end !== "replaced";
  const notes = [
    text,
    ...(isLimited ? (["hubOneResponsePerPerson"] as const) : []),
    ...unsavedNotes(ended, model, isLimited),
  ];

  // The page load starts over by itself: it shows the response this browser holds now, or an empty form.
  const startAgain = () => {
    if (carriesAnswers) keepAnswers(formId, model);
    reloadPage();
  };

  return (
    <div ref={screenRef} role="alert" tabIndex={-1} style={{ outline: "none" }}>
      <PublicStatusPage
        icon={icon}
        layout={isEmbed ? "embed" : "page"}
        message={notes.map((key) => respondentString(model, key))}
        title={respondentString(model, title)}
        tone="neutral"
      >
        <button
          className={publicStatusClassNames.action}
          onClick={startAgain}
          type="button"
        >
          {respondentString(model, action)}
        </button>
      </PublicStatusPage>
    </div>
  );
}

/** What happens to the answers that the refused save held. Nothing is promised where a new response may be refused. */
function unsavedNotes(
  { end, hasUnsavedAnswers }: EndedResponse,
  model: SurveyModel,
  isLimited: boolean,
): HubStringKey[] {
  if (!hasUnsavedAnswers) return [];
  if (end !== "expired" || isLimited) return ["hubLastChangesNotSaved"];
  return hasUploads(model)
    ? ["hubAnswersCarried", "hubUploadsNotCarried"]
    : ["hubAnswersCarried"];
}

/** Takes the focus only from this page: an embed's host page may be in use. */
function useScreenFocus(onSeen: () => void) {
  const screenRef = useRef<HTMLDivElement>(null);
  const onSeenRef = useRef(onSeen);
  useEffect(() => {
    if (!document.hasFocus()) return;
    screenRef.current?.focus({ preventScroll: true });
    onSeenRef.current();
  }, []);
  return screenRef;
}
