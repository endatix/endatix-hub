"use client";

import { Eye } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { forgetPreviewStep } from "@/lib/survey-features/survey-design/ui";
import {
  CREATOR_TAB_QUERY_KEY,
  parseCreatorTabUrlSlug,
  SURVEY_CREATOR_BUILT_IN_TAB,
} from "@/lib/survey-js";

/** Opens Preview, and closes it again. Pressed while the address says that Preview is open. */
export function PreviewButton({
  onToggle,
}: Readonly<{ onToggle: () => void }>) {
  // Leaving the designer: its history entry is no longer the current one.
  useEffect(() => forgetPreviewStep, []);
  const tab = parseCreatorTabUrlSlug(
    useSearchParams().get(CREATOR_TAB_QUERY_KEY),
  );
  const isShown = tab === SURVEY_CREATOR_BUILT_IN_TAB.preview;
  return (
    <Button
      // The Creator names its Preview panel after this id, which its own hidden tab would have.
      id={`tab-${SURVEY_CREATOR_BUILT_IN_TAB.preview}`}
      variant="outline"
      aria-pressed={isShown}
      className="aria-pressed:border-primary aria-pressed:bg-accent aria-pressed:text-primary max-md:w-9 max-md:has-[>svg]:px-0 dark:aria-pressed:border-primary dark:aria-pressed:bg-accent"
      onClick={onToggle}
    >
      <Eye />
      <span className="max-md:sr-only">Preview</span>
    </Button>
  );
}
