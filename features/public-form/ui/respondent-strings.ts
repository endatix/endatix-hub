import { surveyLocalization, type SurveyModel } from "survey-core";

/**
 * Hub's own respondent strings, added to SurveyJS's English strings: a form's other locales fall back
 * to them the way they fall back for SurveyJS's own, and a locale pack may translate them by key.
 */
const HUB_STRINGS = {
  hubSecurityCheckFailed:
    "We couldn't run the security check. Disable content blockers and try again.",
  hubNotSubmittedTitle: "Your answers are not submitted yet",
  hubAnswersKept:
    "Your answers are still on this page. Try again when the survey is open.",
  hubResponseExpiredTitle: "Your response has expired",
  hubResponseExpired: "It was open for too long to be continued.",
  hubResponseUnconfirmedTitle: "Your response may already be submitted",
  hubResponseUnconfirmed:
    "Your answers were sent, but no confirmation came back. Ask whoever sent you this form before you answer it again.",
  hubResponseFinishedTitle: "This response is already submitted",
  hubResponseFinished:
    "It was finished outside this page, so it can't be changed here.",
  hubResponseReplacedTitle: "You have a newer response",
  hubResponseReplaced:
    "Another response to this form was opened in this browser. You can continue that one.",
  hubReplacedByLink:
    "A personal link to this form was opened in this browser. If the link is yours, open it again to continue. Otherwise, use another browser to answer.",
  hubResponseSignInTitle: "Sign in again to continue",
  hubResponseSignIn:
    "This response belongs to the account that was signed in when it was saved. Sign in with that account to continue it.",
  hubResponseNotYours:
    "If it isn't yours, load this page again to start your own.",
  hubSignIn: "Sign in",
  hubLinkStoppedTitle: "This page can't save your answers anymore",
  hubLinkStopped:
    "To continue, open the personal link from your latest invitation. If it doesn't open, ask whoever sent it to you.",
  hubOneResponsePerPerson:
    "This form takes one response per person, so you may not be able to start another.",
  hubAnswersCarried:
    "If you start a new response, the answers you gave here are filled in for you.",
  hubStartsEmpty: "If you start a new response, it starts empty.",
  hubUploadsNotCarried:
    "Files, recordings and signatures can't be moved, so please add them again.",
  hubLastChangesNotSaved: "Your last changes on this page were not saved.",
  hubStartNewResponse: "Start a new response",
  hubOpenCurrentResponse: "Open the newer response",
  hubNotOpenedTitle: "We couldn't open a new response",
  hubNotOpened:
    "Your answers are still here. Try again, and they are filled in for you.",
  hubTryAgain: "Try again",
} as const;

export type HubStringKey = keyof typeof HUB_STRINGS;
/** The complete page's titles around a save: SurveyJS's own, and one for a form that closed meanwhile. */
type SaveStringKey = "savingData" | "savingDataError" | "hubNotSubmittedTitle";

function registerHubStrings(): void {
  const english = (surveyLocalization.locales.en ??= {});
  for (const [key, text] of Object.entries(HUB_STRINGS)) {
    english[key] ??= text;
  }
}

/** A Hub string in the survey's current locale. */
export function respondentString(
  survey: SurveyModel,
  key: HubStringKey,
): string {
  registerHubStrings();
  return survey.getLocalizationString(key);
}

/**
 * A complete-page title in every locale the form uses, as `locCompletedHtml` JSON, so switching the
 * language on the complete page never brings back a locale's own thank-you copy.
 */
export function completePageTitle(
  survey: SurveyModel,
  key: SaveStringKey,
): Record<string, string> {
  registerHubStrings();
  const title: Record<string, string> = {
    default: heading(
      surveyLocalization.getString(key, surveyLocalization.defaultLocale),
    ),
  };
  // A single-language form in "de" lists no used locales: its own locale still needs a title.
  for (const locale of new Set([...survey.getUsedLocales(), survey.locale])) {
    if (locale && locale !== surveyLocalization.defaultLocale) {
      title[locale] = heading(surveyLocalization.getString(key, locale));
    }
  }
  return title;
}

function heading(text: string): string {
  const escaped = text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
  return `<h3>${escaped}</h3>`;
}
