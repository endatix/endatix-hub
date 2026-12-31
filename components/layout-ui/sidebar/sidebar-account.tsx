"use client";

import { useSession } from "next-auth/react";
import { ChevronsUpDown } from "lucide-react";
import UserAvatar from "@/components/user/user-avatar";
import {
  SidebarFooter,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";
import { getCurrentUserInfo } from "@/features/users/user-utils";
import NavUser from "./nav-user";

/** The account menu at the bottom of a sidebar. */
export function SidebarAccount({
  isPlatformAdmin,
}: Readonly<{ isPlatformAdmin?: boolean }>) {
  const { data: session } = useSession();
  const isLoggedIn = session?.user !== null;
  const currentUserInfo = getCurrentUserInfo(session);

  return (
    <SidebarFooter>
      <SidebarMenu>
        <SidebarMenuItem>
          <NavUser
            currentUser={currentUserInfo}
            isPlatformAdmin={isPlatformAdmin}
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
  );
}
