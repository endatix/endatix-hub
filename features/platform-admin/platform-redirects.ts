/**
 * Old addresses of the pages that moved to `/platform`, one by one: the pages
 * left under `/admin` must not move. Next keeps the query string. Temporary, so
 * a downgrade is not stuck behind a browser's cached redirect.
 * Read by next.config.ts, so this file imports nothing.
 */
export const platformRedirects = [
  ["/admin", "/platform"],
  ["/admin/tenants", "/platform/tenants"],
  ["/admin/signup-requests", "/platform/signup-requests"],
  ["/admin/platform-admins", "/platform/admins"],
  ["/admin/auth", "/platform/configuration/auth"],
  ["/admin/email", "/platform/configuration/email"],
  ["/admin/storage", "/platform/configuration/storage"],
  ["/admin/environment", "/platform/configuration/environment"],
  // Where the breadcrumb's "Configuration" leads.
  ["/platform/configuration", "/platform/configuration/auth"],
].map(([source, destination]) => ({ source, destination, permanent: false }));
