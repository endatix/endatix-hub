import { auth } from "@/auth";
import SidebarNav from "@/components/layout-ui/sidebar/sidebar-nav";
import {
  saasManagementFlag,
  termsAcceptanceEnabled,
} from "@/lib/feature-flags/flags";
import { getWayBackLabel } from "../get-way-back-label.server";
import { PlatformSidebar } from "./platform-sidebar";

export async function PlatformNavSlot({
  navItemKeys,
}: Readonly<{ navItemKeys: string[] }>) {
  const session = await auth();

  // The page refuses this caller; its menu must not list the area either.
  if (!session?.accessToken || !navItemKeys.includes("platformAdmin")) {
    return <SidebarNav initialNavItemKeys={navItemKeys} />;
  }

  const [showSaasPages, showLegalPages, backLabel] = await Promise.all([
    saasManagementFlag(),
    termsAcceptanceEnabled(),
    getWayBackLabel(session.accessToken),
  ]);

  return (
    <PlatformSidebar
      showSaasPages={showSaasPages}
      showLegalPages={showLegalPages}
      backLabel={backLabel}
    />
  );
}
