"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

type SaveThemeButtonProps = { onSave: () => Promise<unknown> };

/** A theme has no draft: it goes live only when the author says so. */
export function SaveThemeButton({ onSave }: Readonly<SaveThemeButtonProps>) {
  const [isSaving, setIsSaving] = useState(false);
  const save = () => {
    setIsSaving(true);
    void onSave().finally(() => setIsSaving(false));
  };
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant="outline" onClick={save} disabled={isSaving}>
          {isSaving ? "Saving theme..." : "Save theme"}
        </Button>
      </TooltipTrigger>
      <TooltipContent>
        Your theme change is not saved. Respondents see it as soon as you save
        it.
      </TooltipContent>
    </Tooltip>
  );
}
