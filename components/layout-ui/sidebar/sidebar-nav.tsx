"use client";

import { useSession } from "next-auth/react";
import { useBrand } from "@/lib/branding/client";
import { withBrandHelpLinks } from "@/lib/constants";
import { SitemapService } from "@/services/sitemap-service";
import { TenantSwitcher } from "@/components/layout-ui/sidebar/tenant-switcher";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar";
import {
  FirstStepsMenuGroup,
  GetStartedMenuItem,
} from "@/features/first-steps";
import { WhatsNewMenuItem, WhatsNewTour } from "@/features/whats-new";
import { SidebarAccount } from "./sidebar-account";
import { SidebarNavItem } from "./sidebar-nav-item";
import { useSidebarMainNav } from "./use-sidebar-main-nav";

type SidebarFolder = {
  id: string;
  name: string;
  slug: string;
};

type SidebarNavProps = {
  initialFolders?: SidebarFolder[];
  initialNavItemKeys?: string[];
};

const SidebarNav = ({
  initialFolders,
  initialNavItemKeys,
}: Readonly<SidebarNavProps>) => {
  const { data: session, status } = useSession();
  const { state } = useSidebar();
  const isSidebarCollapsed = state === "collapsed";
  const mainNavItems = useSidebarMainNav(
    initialFolders,
    initialNavItemKeys,
    status === "authenticated" && !!session,
  );
  const brand = useBrand();
  const secondaryNavItems = withBrandHelpLinks(
    SitemapService.getSecondarySitemap(),
    brand,
  );

  return (
    <>
      <Sidebar collapsible="icon">
        <SidebarHeader>
          <TenantSwitcher />
        </SidebarHeader>
        <SidebarContent>
          <SidebarGroup>
            <SidebarMenu>
              {mainNavItems.map((item) => (
                <SidebarNavItem
                  key={item.title}
                  item={item}
                  isCollapsed={isSidebarCollapsed}
                />
              ))}
            </SidebarMenu>
          </SidebarGroup>
          <FirstStepsMenuGroup />
          <SidebarGroup className="mt-auto">
            <SidebarGroupContent>
              <SidebarMenu>
                {secondaryNavItems.map((item) => (
                  <SidebarNavItem
                    key={item.title}
                    item={item}
                    isCollapsed={isSidebarCollapsed}
                    size="sm"
                  />
                ))}
                <GetStartedMenuItem />
                <WhatsNewMenuItem />
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        </SidebarContent>
        <SidebarAccount
          isPlatformAdmin={initialNavItemKeys?.includes("platformAdmin")}
        />
        <SidebarRail />
      </Sidebar>
      <WhatsNewTour />
    </>
  );
};

export default SidebarNav;
