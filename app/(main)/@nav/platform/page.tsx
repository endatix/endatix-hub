import { getAuthorizedNavItemKeys } from "@/features/navigation/filter-nav-by-auth/server";
import { PlatformNavSlot } from "@/features/platform-admin/ui/platform-nav-slot";

export default async function PlatformNav() {
  return <PlatformNavSlot navItemKeys={await getAuthorizedNavItemKeys()} />;
}
