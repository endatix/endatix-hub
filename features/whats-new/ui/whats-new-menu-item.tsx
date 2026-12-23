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
        // The collapsed menu hides the text.
        aria-label={unseen ? "What's new, unread" : "What's new"}
        onClick={() => {
          // On a phone the menu is itself an overlay, and overlays do not stack.
          setOpenMobile(false);
          openTour();
        }}
      >
        <span className="relative shrink-0">
          <Megaphone className="size-4" />
          {unseen && <UnreadDot />}
        </span>
        <span>What&apos;s new</span>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}

/** On the icon: the collapsed menu shows nothing else. */
function UnreadDot() {
  return (
    <span
      aria-hidden="true"
      data-slot="whats-new-unread"
      className="absolute -top-0.5 -right-0.5 size-2 rounded-full bg-primary ring-2 ring-sidebar"
    />
  );
}
