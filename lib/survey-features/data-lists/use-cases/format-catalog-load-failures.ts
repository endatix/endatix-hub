/** A data list whose translation catalog failed to load, with the questions bound to it. */
export type CatalogLoadFailure = {
  questionNames: readonly string[];
  message: string;
};

const MAX_NAMED_QUESTIONS = 3;

/**
 * One message for every data list that failed in a Translations refresh: the questions bound to
 * them (the first few by name) and the reason, so a form with hundreds of missing lists shows one toast.
 */
export function formatCatalogLoadFailures(
  failures: readonly CatalogLoadFailure[],
): string {
  const names = failures.flatMap((failure) => failure.questionNames);
  const label = names.length === 1 ? "Question" : "Questions";
  return `${label} ${formatQuestionNames(names)}: ${formatReason(failures)}`;
}

function formatQuestionNames(names: readonly string[]): string {
  const named = names
    .slice(0, MAX_NAMED_QUESTIONS)
    .map((name) => `"${name}"`)
    .join(", ");
  const rest = names.length - MAX_NAMED_QUESTIONS;
  return rest > 0 ? `${named} and ${rest} more` : named;
}

function formatReason(failures: readonly CatalogLoadFailure[]): string {
  const messages = new Set(failures.map((failure) => failure.message));
  const reason =
    messages.size === 1
      ? [...messages][0]
      : "Data lists couldn't be loaded for translations.";
  return failures.length === 1
    ? reason
    : `${reason} (${failures.length} data lists)`;
}
