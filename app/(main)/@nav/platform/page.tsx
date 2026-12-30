import { auth } from "@/auth";
import SidebarNav from "@/components/layout-ui/sidebar/sidebar-nav";
import { getAuthorizedNavItemKeys } from "@/features/navigation/filter-nav-by-auth/server";
import { readAssumeSession } from "@/features/platform-admin/assume-tenant/read-assume-session";
import { PlatformSidebar } from "@/features/platform-admin/ui/platform-sidebar";
import { EndatixApi, ApiResult } from "@/lib/endatix-api";
import {
  saasManagementFlag,
  tenantManagementFlag,
} from "@/lib/feature-flags/flags";

export default async function PlatformNavSlot() {
  const [session, navItemKeys] = await Promise.all([
    auth(),
    getAuthorizedNavItemKeys(),
  ]);

  // The page refuses this caller; its menu must not list the area either.
  if (!session?.accessToken || !navItemKeys.includes("platformAdmin")) {
    return <SidebarNav initialNavItemKeys={navItemKeys} />;
  }

  const [showSignupRequests, backLabel] = await Promise.all([
    saasManagementFlag(),
    wayBackLabel(session.accessToken),
  ]);

  return (
    <PlatformSidebar
      showSignupRequests={showSignupRequests}
      backLabel={backLabel}
    />
  );
}

async function wayBackLabel(accessToken: string): Promise<string | undefined> {
  if (readAssumeSession(accessToken)) {
    return undefined;
  }

  if (!(await tenantManagementFlag())) {
    return "Back to forms";
  }

  const settings = await new EndatixApi(accessToken).tenant.getSettings();
  const name = ApiResult.isSuccess(settings) && settings.data.name?.trim();

  return name ? `Back to ${name}` : "Back to forms";
}
