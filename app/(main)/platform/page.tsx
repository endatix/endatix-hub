import { PlatformAdminShell } from "@/features/platform-admin/ui/platform-admin-shell";
import {
  getPlatformDashboard,
  requirePlatformAdmin,
} from "@/features/platform-admin/server";
import { PlatformDashboard } from "@/features/platform-admin/view-platform-dashboard/ui/platform-dashboard";

export const metadata = { title: "Admin · Overview" };

export default async function PlatformOverviewPage() {
  const session = await requirePlatformAdmin();
  const dashboard = await getPlatformDashboard(session);

  return (
    <PlatformAdminShell
      title="Overview"
      description="Manage tenants, platform administrators, and safe platform configuration from one place."
    >
      <PlatformDashboard dashboard={dashboard} />
    </PlatformAdminShell>
  );
}
