import type { Route } from "next";

const workspacePath =
  /^\/(?:forms|admin|folders|data-lists|settings)(?:\/[\w-]+)*\/?$/;
const filePage = /^\/forms\/([^/]+)\/submissions\/([^/]+)\/files\/(.+)$/;
const decimalId = /^[1-9]\d*$/;
/** The Terms review page and the Privacy notice never return to themselves. */
const termsPages = /^\/settings\/terms(?:\/|$)/;
const navigationKeys = new Set([
  "tab",
  "page",
  "pageSize",
  "sort",
  "sortBy",
  "sortDir",
  "direction",
  "view",
]);

/** Forms list filters keep only the values the list understands (`features/forms/list-forms`). */
const enumKeys: Record<string, readonly string[]> = {
  browse: ["all", "unassigned"],
  status: ["enabled", "disabled"],
  visibility: ["public", "private"],
};

/** Carry only workspace navigation, never auth, respondent links or submitted values. */
export function workspaceDestination(value?: string): Route {
  if (typeof value !== "string") return "/forms";
  const [path, query] = value.split("?");
  if (!isWorkspaceDestinationPath(path)) return "/forms";
  const safe = new URLSearchParams();
  for (const [key, val] of new URLSearchParams(query)) {
    if (isNavigationParam(key, val)) safe.set(key, val);
  }
  const search = safe.toString();
  return (search ? `${path}?${search}` : path) as Route;
}

function isNavigationParam(key: string, value: string) {
  if (key in enumKeys) return enumKeys[key].includes(value);
  return navigationKeys.has(key) && /^[\w:-]{1,40}$/.test(value);
}

/** A file page can carry one encoded name. Other workspace routes keep their own path grammar. */
function isWorkspaceDestinationPath(path: string) {
  const file = filePage.exec(path);
  if (!file) return workspacePath.test(path) && !termsPages.test(path);
  const [, formId, submissionId, segment] = file;
  if (!decimalId.test(formId) || !decimalId.test(submissionId)) return false;
  try {
    const name = decodeURIComponent(segment);
    if (!isSingleFileName(name)) return false;
    return (
      path ===
      `/forms/${formId}/submissions/${submissionId}/files/${encodeURIComponent(name)}`
    );
  } catch {
    return false;
  }
}

function isSingleFileName(name: string) {
  // The file page reads a decoded name. Never admit another escape, separator or dot segment.
  return (
    !!name.trim() &&
    name !== "." &&
    name !== ".." &&
    !/[/%\\\p{Cc}]/u.test(name)
  );
}
