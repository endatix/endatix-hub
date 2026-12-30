import { auth } from "@/auth";
import SidebarNav from "@/components/layout-ui/sidebar/sidebar-nav";
import { getAuthorizedNavItemKeys } from "@/features/navigation/filter-nav-by-auth/server";
import { saasManagementFlag } from "@/lib/feature-flags/flags";
import { getWayBackLabel } from "../get-way-back-label.server";
import { PlatformSidebar } from "./platform-sidebar";

export async function PlatformNavSlot() {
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
    getWayBackLabel(session.accessToken),
  ]);

  return (
    <PlatformSidebar
      showSignupRequests={showSignupRequests}
      backLabel={backLabel}
    />
  );
}
