export const TERMS_REVIEW_PATH = "/settings/terms";
export const PRIVACY_NOTICE_PATH = "/settings/terms/privacy";

/** The review page and the Privacy notice under it. */
export function isTermsPage(pathname: string) {
  return (
    pathname === TERMS_REVIEW_PATH ||
    pathname.startsWith(`${TERMS_REVIEW_PATH}/`)
  );
}
