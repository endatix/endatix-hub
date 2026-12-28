/**
 * The codes of the refusals after a personal link was opened in the same browser. Not in ERROR_CODE: one
 * more entry there makes the bundler regroup a shared chunk, 14 to 17 KB more on most Hub pages.
 */
export const REPLACED_BY_LINK = "submission_replaced_by_link";
/** The page's own response was finished, so the person is not sent on to answer again. */
export const FINISHED_BEFORE_LINK = "submission_ended_before_link";
