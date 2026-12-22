/** A row's status in "All checks and settings". */
export type CheckStatus = "OK" | "Needs review" | "Unavailable" | "Pending" | "Setting";

/** Label, detail, status: one row in "All checks and settings", the Hub's own checks and the server's. */
export type CheckRow = [string, string, CheckStatus];
