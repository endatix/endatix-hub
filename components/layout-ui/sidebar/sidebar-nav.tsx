"use client";

import { useSession } from "next-auth/react";
import { ChevronsUpDown } from "lucide-react";
import { useBrand } from "@/lib/branding/client";
import { withBrandHelpLinks } from "@/lib/constants";
import { SitemapService } from "@/services/sitemap-service";
import UserAvatar from "@/components/user/user-avatar";
import NavUser from "./nav-user";
import { TenantSwitcher } from "@/components/layout-ui/sidebar/tenant-switcher";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar";
import { getCurrentUserInfo } from "@/features/users/user-utils";
import {
  FirstStepsMenuGroup,
  GetStartedMenuItem,
} from "@/features/first-steps";
import { WhatsNewMenuItem, WhatsNewTour } from "@/features/whats-new";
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
  const isLoggedIn = session?.user !== null;
  const currentUserInfo = getCurrentUserInfo(session);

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
        <SidebarFooter>
          <SidebarMenu>
            <SidebarMenuItem>
              <NavUser
                currentUser={currentUserInfo}
                trigger={
                  <SidebarMenuButton
                    size="lg"
                    className="data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground"
                    tooltip="Account"
                  >
                    <UserAvatar
                      className="h-8 w-8 rounded-lg"
                      isLoggedIn={isLoggedIn}
                      displayName={currentUserInfo?.displayName}
                    />
                    <div className="grid flex-1 text-left text-sm leading-tight">
                      <span className="truncate font-medium">
                        {currentUserInfo?.email}
                      </span>
                      <span className="truncate text-xs text-muted-foreground">
                        {isLoggedIn ? "Signed in" : "Sign in"}
                      </span>
                    </div>
                    <ChevronsUpDown className="ml-auto size-4" />
                  </SidebarMenuButton>
                }
              />
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarFooter>
        <SidebarRail />
      </Sidebar>
      <WhatsNewTour />
    </>
  );
};

export default SidebarNav;
