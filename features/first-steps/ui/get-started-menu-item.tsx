"use client";

import { ListChecks } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "@/components/ui/toast";
import {
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { useHubGuide } from "@/features/hub-guide";
import { writeExpanded } from "../expanded-cookie.client";
import { focusChecklist } from "../focus.client";

/** "Get started" in the left menu's lower group: brings the checklist back after it was put away. */
export function GetStartedMenuItem() {
  const { canGetStarted, checklist } = useHubGuide();
  return canGetStarted && !checklist ? <Entry /> : null;
}

function Entry() {
  const { showChecklist } = useHubGuide();
  const { setOpen } = useSidebar();
  const [isPending, setPending] = useState(false);
  // This entry goes away when the checklist is there.
  useEffect(() => (isPending ? focusChecklist : undefined), [isPending]);

  async function bringBack() {
    if (isPending) return;
    setPending(true);
    writeExpanded(true);
    setOpen(true);
    if (await showChecklist()) return;
    setPending(false);
    toast.error("The checklist could not be opened. Try again.");
  }

  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        data-slot="get-started"
        size="sm"
        tooltip="Get started"
        aria-label="Get started"
        onClick={bringBack}
      >
        <ListChecks />
        <span>Get started</span>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}
