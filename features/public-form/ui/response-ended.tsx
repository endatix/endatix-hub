"use client";

import {
  hasAnswersToKeep,
  hasUploads,
  keepAnswers,
} from "@/features/public-form/application/carried-answers";
import {
  isFinishedEnd,
  type ResponseEnd,
} from "@/features/public-form/application/response-end";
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
  Link2Off,
  LockKeyhole,
  type LucideIcon,
} from "lucide-react";
import { useTransition } from "react";
import type { SurveyModel } from "survey-core";
import { RespondentScreen } from "./respondent-screen";
import { respondentString, type HubStringKey } from "./respondent-strings";
import type { EndedResponse } from "./use-response-page.hook";

/** A Submit whose answer was lost looks like an expired response: the API gives both the same code. */
type Screen = ResponseEnd | "unconfirmed";

const MAY_BE_SUBMITTED: ReadonlySet<ResponseEnd> = new Set<ResponseEnd>([
  "expired",
  "linkStopped",
  "replacedByLink",
]);

const screenOf = ({ end, unsaved }: EndedResponse): Screen =>
  unsaved === "maybeSubmitted" && MAY_BE_SUBMITTED.has(end)
    ? "unconfirmed"
    : end;

const SCREENS: Record<
  Screen,
  {
    icon: LucideIcon;
    title: HubStringKey;
    text: HubStringKey;
    /** Without one there is nothing to do on this page. */
    action?: HubStringKey;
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
  finishedBeforeLink: {
    icon: CircleCheck,
    title: "hubResponseFinishedTitle",
    text: "hubResponseFinished",
  },
  replaced: {
    icon: Copy,
    title: "hubResponseReplacedTitle",
    text: "hubResponseReplaced",
    action: "hubOpenCurrentResponse",
  },
  replacedByLink: {
    icon: Link2Off,
    title: "hubLinkStoppedTitle",
    text: "hubReplacedByLink",
  },
  signIn: {
    icon: LockKeyhole,
    title: "hubResponseSignInTitle",
    text: "hubResponseSignIn",
    action: "hubSignIn",
  },
  linkStopped: {
    icon: Link2Off,
    title: "hubLinkStoppedTitle",
    text: "hubLinkStopped",
  },
};

type ResponseEndedProps = {
  formId: string;
  ended: EndedResponse;
  /** Shows the screen for it, and says so, when a personal link was opened meanwhile. */
  endIfReplacedByLink: () => Promise<boolean>;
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
  endIfReplacedByLink,
  model,
  isEmbed,
  limitOnePerUser,
  respondentKey,
  onSeen,
}: Readonly<ResponseEndedProps>) {
  const [isPending, startTransition] = useTransition();
  const { icon, title } = SCREENS[screenOf(ended)];
  const carriesAnswers =
    ended.end === "expired" &&
    ended.unsaved !== "none" &&
    respondentKey !== undefined &&
    hasAnswersToKeep(model);
  const isLimited = limitOnePerUser && startsAnother(ended);
  const notes = [
    ...lossNotes(ended, isLimited),
    ...startNotes({ ended, model, isLimited, carriesAnswers }),
  ];

  const heading = respondentString(model, title);
  const message = notes.map((key) => respondentString(model, key));

  // The page load starts over by itself: it shows the response this browser holds now, or an empty form.
  const startAgain = () =>
    startTransition(async () => {
      if (await endIfReplacedByLink()) return;
      if (carriesAnswers) keepAnswers(formId, respondentKey, model);
      reloadPage();
    });

  return (
    <RespondentScreen
      // Another end is another screen: it takes the focus, or is announced, again.
      key={ended.end}
      isPending={isPending}
      heading={heading}
      icon={icon}
      isEmbed={isEmbed}
      message={message}
      {...actionOf(ended, model, startAgain)}
      onSeen={onSeen}
      tone="neutral"
    />
  );
}

/** The other screens lead back to a response that is already there. */
const startsAnother = ({ end, isPersonalLink }: EndedResponse) =>
  !isPersonalLink && (end === "expired" || end === "finished");

/** Only the link itself continues a personal link's response, so the page has nothing to offer. */
const hasNoWayOn = ({ end, isPersonalLink }: EndedResponse) =>
  isPersonalLink || end === "replacedByLink";

function actionOf(
  ended: EndedResponse,
  model: SurveyModel,
  startAgain: () => void,
) {
  const { action } = SCREENS[screenOf(ended)];
  if (!action || hasNoWayOn(ended)) return {};

  const label = { action: respondentString(model, action) };
  return ended.end === "signIn"
    ? { ...label, href: signInHref() }
    : { ...label, onAction: startAgain };
}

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
  if (isFinishedEnd(end) && unsaved === "maybeSubmitted") return [];
  const { text } = SCREENS[screenOf(ended)];
  if (end === "replacedByLink" && unsaved === "maybeSubmitted") {
    return [text, "hubReplacedByLink"];
  }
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
  ended,
  model,
  isLimited,
  carriesAnswers,
}: StartNotes): HubStringKey[] {
  const { end, unsaved } = ended;
  if (end === "signIn") return ["hubResponseNotYours"];
  if (!startsAnother(ended)) return [];
  if (isLimited) return ["hubOneResponsePerPerson"];
  const leavesUploads =
    end === "expired" && unsaved !== "none" && hasUploads(model);
  return [
    carriesAnswers ? "hubAnswersCarried" : "hubStartsEmpty",
    ...(leavesUploads ? (["hubUploadsNotCarried"] as const) : []),
  ];
}
