import type { DesignerOwner } from "./designer-access.server";

/** For a page that does not say which designer asks: it was opened before an update of the Hub. */
export const RELOAD_PAGE = "Reload the page and try again.";

const OWNER_HEADER = "X-Designer-Scope";

/** Names the designer that asks a web route. */
export const ownerHeaders = ({ scope }: DesignerOwner) => ({
  [OWNER_HEADER]: encodeURIComponent(scope),
});

/** The designer that asks, as `ownerHeaders` sent it; `undefined` when it cannot be read. */
export function ownerFrom(
  headers: Headers,
  formId: string,
): DesignerOwner | undefined {
  try {
    const scope = decodeURIComponent(headers.get(OWNER_HEADER) ?? "");
    return scope ? { formId, scope } : undefined;
  } catch {
    return undefined;
  }
}
