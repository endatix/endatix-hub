import MainHeader from "@/components/layout-ui/header/main-header";
import { PlatformSupportLineSlot } from "@/features/platform-admin/assume-tenant/ui/platform-support-line-slot";

export default function PlatformHeaderSlot() {
  return (
    <>
      <PlatformSupportLineSlot />
      <MainHeader />
    </>
  );
}
