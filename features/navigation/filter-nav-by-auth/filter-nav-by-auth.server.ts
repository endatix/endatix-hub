import type { Session } from "next-auth";
import { cache } from "react";
import { auth } from "@/auth";
import { authorization } from "@/features/auth/authorization";
import { SitemapService } from "@/services/sitemap-service";
import type { INavItem } from "@/types/navigation-models";
import {
  reportingExportFlag,
  storageStatsFlag,
} from "@/lib/feature-flags/flags";
import {
  filterNavByAuth,
  getNavItemKeys,
  type NavigationAuthData,
} from "./filter-nav-by-auth";

/** The keys of the pages this installation has switched off. */
async function switchedOffNavKeys(): Promise<Set<string>> {
  const [reportingExport, storageStats] = await Promise.all([
    reportingExportFlag(),
    storageStatsFlag(),
  ]);

  const keys = new Set<string>();
  if (!reportingExport) {
    keys.add("exportFormats");
  }
  if (!storageStats) {
    keys.add("organizationOverview");
  }
  return keys;
}

function withoutKeys(
  items: readonly INavItem[],
  keys: ReadonlySet<string>,
): INavItem[] {
  return items
    .filter((item) => !keys.has(item.key))
    .map((item) =>
      item.children
        ? { ...item, children: withoutKeys(item.children, keys) }
        : item,
    );
}

function hasUsableSession(session: Session | null): session is Session {
  return (
    session?.user?.id !== undefined &&
    session.accessToken !== undefined &&
    !session.error
  );
}

/**
 * Filters navigation by the current user's roles and permissions.
 * UX-only: route guards enforce access. On auth resolution failure, gated items are hidden.
 */
export async function filterNavByCurrentUser(
  items: readonly INavItem[],
  session: Session | null,
): Promise<INavItem[]> {
  if (!hasUsableSession(session)) {
    return filterNavByAuth(items, null);
  }

  const authService = await authorization(session);
  const authDataResult = await authService.getAuthorizationData();
  if (!authDataResult.success) {
    return filterNavByAuth(items, null);
  }

  const authData: NavigationAuthData = {
    roles: authDataResult.data.roles,
    permissions: authDataResult.data.permissions,
    isAdmin: authDataResult.data.isAdmin,
  };

  return filterNavByAuth(items, authData);
}

/**
 * Request-memoized nav keys for the current session. Use from @nav server slots.
 */
export const getAuthorizedNavItemKeys = cache(async (): Promise<string[]> => {
  const session = await auth();
  // Switched-off pages go first, so a group they leave empty is hidden too.
  const installed = withoutKeys(
    SitemapService.getTopLevelSitemap(),
    await switchedOffNavKeys(),
  );

  return getNavItemKeys(await filterNavByCurrentUser(installed, session));
});
