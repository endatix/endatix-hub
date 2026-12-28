"use client";

import {
  hasAnswersToKeep,
  hasUploads,
  keepAnswers,
} from "@/features/public-form/application/carried-answers";
import type { ResponseEnd } from "@/features/public-form/application/response-end";
import {
  RETURN_URL_PARAM,
  SIGNIN_PATH,
} from "@/features/auth/infrastructure/auth-constants";
import { withBasePath } from "@/lib/hosting";
import { reloadPage } from "@/lib/utils/reload-page";
import {
  CircleCheck,
  CircleHelp,
  Clock,
  Copy,
  LockKeyhole,
  type LucideIcon,
} from "lucide-react";
import type { SurveyModel } from "survey-core";
import { RespondentScreen } from "./respondent-screen";
import { respondentString, type HubStringKey } from "./respondent-strings";
import type { EndedResponse } from "./use-response-page.hook";

/** A Submit whose answer was lost looks like an expired response: the API gives both the same code. */
type Screen = ResponseEnd | "unconfirmed";

const screenOf = ({ end, unsaved }: EndedResponse): Screen =>
  end === "expired" && unsaved === "maybeSubmitted" ? "unconfirmed" : end;

const SCREENS: Record<
  Screen,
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
  unconfirmed: {
    icon: CircleHelp,
    title: "hubResponseUnconfirmedTitle",
    text: "hubResponseUnconfirmed",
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
  signIn: {
    icon: LockKeyhole,
    title: "hubResponseSignInTitle",
    text: "hubResponseSignIn",
    action: "hubSignIn",
  },
};

type ResponseEndedProps = {
  formId: string;
  ended: EndedResponse;
  model: SurveyModel;
  isEmbed: boolean;
  /** The API counts unfinished responses too, so starting again may be refused. */
  limitOnePerUser: boolean;
  respondentKey?: string;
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
  respondentKey,
  onSeen,
}: Readonly<ResponseEndedProps>) {
  const { icon, title, action } = SCREENS[screenOf(ended)];
  const carriesAnswers =
    ended.end === "expired" &&
    ended.unsaved !== "none" &&
    respondentKey !== undefined &&
    hasAnswersToKeep(model);
  const isLimited = limitOnePerUser && startsAnother(ended.end);
  const notes = [
    ...lossNotes(ended, isLimited),
    ...startNotes({ ended, model, isLimited, carriesAnswers }),
  ];

  const heading = respondentString(model, title);
  const message = notes.map((key) => respondentString(model, key));

  // The page load starts over by itself: it shows the response this browser holds now, or an empty form.
  const startAgain = () => {
    if (carriesAnswers) keepAnswers(formId, respondentKey, model);
    reloadPage();
  };

  return (
    <RespondentScreen
      action={respondentString(model, action)}
      heading={heading}
      icon={icon}
      isEmbed={isEmbed}
      message={message}
      {...(ended.end === "signIn"
        ? { href: signInHref() }
        : { onAction: startAgain })}
      onSeen={onSeen}
      tone="neutral"
    />
  );
}

/** The other screens lead back to a response that is already there. */
const startsAnother = (end: ResponseEnd) =>
  end === "expired" || end === "finished";

/** Comes back to this page, with the link's values. */
function signInHref(): string {
  const { pathname, search } = window.location;
  const returnUrl = encodeURIComponent(pathname + search);
  return `${withBasePath(SIGNIN_PATH)}?${RETURN_URL_PARAM}=${returnUrl}`;
}

/** Why the response can't be continued, and whether the server misses something that is not carried over. */
function lossNotes(ended: EndedResponse, isLimited: boolean): HubStringKey[] {
  const { end, unsaved } = ended;
  // Finished by this page's own Submit, whose answer was lost: nothing is missing.
  if (end === "finished" && unsaved === "maybeSubmitted") return [];
  const { text } = SCREENS[screenOf(ended)];
  const isLost = unsaved === "unsaved" && (isLimited || end !== "expired");
  return isLost ? [text, "hubLastChangesNotSaved"] : [text];
}

type StartNotes = {
  ended: EndedResponse;
  model: SurveyModel;
  /** Another response may be refused, so nothing is promised. */
  isLimited: boolean;
  carriesAnswers: boolean;
};

/** What a new response starts with. */
function startNotes({
  ended: { end, unsaved },
  model,
  isLimited,
  carriesAnswers,
}: StartNotes): HubStringKey[] {
  if (end === "signIn") return ["hubResponseNotYours"];
  if (end === "replaced") return [];
  if (isLimited) return ["hubOneResponsePerPerson"];
  const leavesUploads =
    end === "expired" && unsaved !== "none" && hasUploads(model);
  return [
    carriesAnswers ? "hubAnswersCarried" : "hubStartsEmpty",
    ...(leavesUploads ? (["hubUploadsNotCarried"] as const) : []),
  ];
}
