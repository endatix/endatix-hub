import { surveyLocalization, type SurveyModel } from "survey-core";

/**
 * Hub's own respondent strings, added to SurveyJS's English strings: a form's other locales fall back
 * to them the way they fall back for SurveyJS's own, and a locale pack may translate them by key.
 */
const HUB_STRINGS = {
  hubSecurityCheckFailed:
    "We couldn't run the security check. Disable content blockers and try again.",
  hubAnswersKept:
    "Your answers are still on this page. Try again when the survey is open.",
} as const;

type HubStringKey = keyof typeof HUB_STRINGS;
/** SurveyJS's own save strings that the complete page reuses as titles. */
type SaveStringKey = "savingData" | "savingDataError";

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
