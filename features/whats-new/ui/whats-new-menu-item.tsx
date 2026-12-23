"use client";

import { Megaphone } from "lucide-react";
import {
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { useHubGuide } from "@/features/hub-guide/hub-guide-provider";

/** "What's new" in the left menu's lower group. Absent while no release has news. */
export function WhatsNewMenuItem() {
  const { hasTour, unseen, openTour } = useHubGuide();
  const { setOpenMobile } = useSidebar();
  if (!hasTour) return null;

  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        size="sm"
        tooltip="What's new"
        onClick={() => {
          // On a phone the menu is itself an overlay, and overlays do not stack.
          setOpenMobile(false);
          openTour();
        }}
      >
        <Megaphone />
        <span>What&apos;s new</span>
        {unseen && <UnreadDot />}
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}

/** Sits on the icon, so it also shows while the menu is collapsed. */
function UnreadDot() {
  return (
    <>
      <span
        aria-hidden="true"
        data-slot="whats-new-unread"
        className="absolute top-1 left-5 size-2 rounded-full bg-primary"
      />
      <span className="sr-only">, unread</span>
    </>
  );
}
