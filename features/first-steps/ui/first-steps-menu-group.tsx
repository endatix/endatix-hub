"use client";

import { ListChecks } from "lucide-react";
import { flushSync } from "react-dom";
import {
  SidebarGroup,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { useHubGuide } from "@/features/hub-guide";
import { focusChecklist, focusGetStarted } from "../focus.client";
import { FirstStepsChecklist } from "./first-steps-checklist";

/** The checklist in the left menu. The collapsed menu has its icon, which opens the menu. */
export function FirstStepsMenuGroup() {
  const { checklist, dismissChecklist } = useHubGuide();
  const { state, isMobile } = useSidebar();
  if (!checklist) return null;
  return (
    <SidebarGroup>
      {state === "collapsed" && !isMobile ? (
        <OpenMenuButton />
      ) : (
        <FirstStepsChecklist
          steps={checklist}
          onDismiss={() => {
            flushSync(dismissChecklist);
            focusGetStarted();
          }}
        />
      )}
    </SidebarGroup>
  );
}

function OpenMenuButton() {
  const { setOpen } = useSidebar();
  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <SidebarMenuButton
          tooltip="Get started"
          aria-label="Get started"
          onClick={() => {
            flushSync(() => setOpen(true));
            focusChecklist();
          }}
        >
          <ListChecks />
        </SidebarMenuButton>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
