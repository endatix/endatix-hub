"use client";

import { Eye } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import {
  CREATOR_TAB_QUERY_KEY,
  parseCreatorTabUrlSlug,
  SURVEY_CREATOR_BUILT_IN_TAB,
} from "@/lib/survey-js";

/** Opens Preview, and closes it again. Pressed while the address says that Preview is open. */
export function PreviewButton({
  onToggle,
}: Readonly<{ onToggle: () => void }>) {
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
      className="aria-pressed:border-primary aria-pressed:bg-accent aria-pressed:text-primary max-lg:w-9 max-lg:has-[>svg]:px-0 max-md:size-11 dark:aria-pressed:border-primary dark:aria-pressed:bg-accent"
      onClick={onToggle}
    >
      <Eye />
      <span className="max-lg:sr-only">Preview</span>
    </Button>
  );
}
