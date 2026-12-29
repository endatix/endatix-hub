"use client";

import { useEffect, useState, type Ref } from "react";
import { Check, Copy, Link2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { FormAccess } from "../form-access";
import { copyFormLink } from "../copy-form-link";

const COPIED_DURATION = 4000;

type CopyFormLinkButtonProps = {
  formId: string;
  access: FormAccess | null;
  /** `icon` sits beside Share in a header; `labelled` leads the share panel. */
  look?: "icon" | "labelled";
  ref?: Ref<HTMLButtonElement>;
};

/** Copies the form's share link in one click and says who can open it. */
export function CopyFormLinkButton({
  formId,
  access,
  look = "icon",
  ref,
}: Readonly<CopyFormLinkButtonProps>) {
  const [isCopied, setIsCopied] = useState(false);

  useEffect(() => {
    if (!isCopied) return;
    const timer = setTimeout(() => setIsCopied(false), COPIED_DURATION);
    return () => clearTimeout(timer);
  }, [isCopied]);

  const copy = async () => setIsCopied(await copyFormLink(formId, access));

  if (look === "labelled") {
    return (
      <Button ref={ref} onClick={copy}>
        {isCopied ? <Check /> : <Copy />}
        Copy link
      </Button>
    );
  }
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button ref={ref} variant="outline" size="icon" onClick={copy}>
            {isCopied ? <Check /> : <Link2 />}
            <span className="sr-only">Copy link</span>
          </Button>
        </TooltipTrigger>
        <TooltipContent>Copy link</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
