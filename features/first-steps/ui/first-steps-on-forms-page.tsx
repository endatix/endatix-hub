"use client";

import { usePathname } from "next/navigation";
import { useSidebar } from "@/components/ui/sidebar";
import { useHubGuide } from "@/features/hub-guide";
import { FirstStepsChecklist } from "./first-steps-checklist";

/** On a phone the left menu is out of sight, so the checklist is also above the forms. */
export function FirstStepsOnFormsPage() {
  const { checklist, dismissChecklist } = useHubGuide();
  const { isMobile } = useSidebar();
  const pathname = usePathname();
  if (!checklist || !isMobile || pathname !== "/forms") return null;
  return (
    <FirstStepsChecklist
      className="mb-4"
      steps={checklist}
      onDismiss={() => {
        dismissChecklist();
        // The button goes away; the menu is where the checklist comes back.
        document.querySelector<HTMLElement>("[data-sidebar=trigger]")?.focus();
      }}
    />
  );
}
