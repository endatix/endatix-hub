"use client";

import { ChevronDown, X } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Progress } from "@/components/ui/progress";
import { useHubGuide, type FirstStep } from "@/features/hub-guide";
import { cn } from "@/lib/utils";
import { readExpanded, writeExpanded } from "../expanded-cookie.client";
import { FirstStepItem } from "./first-step-item";

interface FirstStepsChecklistProps {
  steps: FirstStep[];
  onDismiss: () => void;
  className?: string;
}

/** What to do first in a new organization, with a tick on each step that is done. */
export function FirstStepsChecklist({
  steps,
  onDismiss,
  className,
}: Readonly<FirstStepsChecklistProps>) {
  const headingId = useId();
  const [isExpanded, setExpanded] = useState(readExpanded);
  const done = steps.filter((each) => each.done).length;
  const isFinished = done === steps.length;
  const { recordFinished } = useHubGuide();
  useEffect(() => {
    if (isFinished) recordFinished(steps);
  }, [isFinished, steps, recordFinished]);

  return (
    <section
      aria-labelledby={headingId}
      data-slot="first-steps"
      className={cn(
        "rounded-lg border bg-card text-card-foreground",
        className,
      )}
    >
      <Collapsible
        open={isExpanded}
        onOpenChange={(isOpen) => {
          setExpanded(isOpen);
          writeExpanded(isOpen);
        }}
      >
        <div className="flex items-center gap-1 p-1">
          <h2 id={headingId} className="min-w-0 flex-1">
            <CollapsibleTrigger
              data-slot="first-steps-toggle"
              className="flex w-full items-center gap-2 rounded-md p-2 text-left text-sm font-medium outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-focus-ring [&[data-state=open]>svg]:rotate-180"
            >
              <span className="truncate">Get started</span>
              <span className="ml-auto shrink-0 text-xs font-normal text-muted-foreground">
                {done} of {steps.length}
              </span>
              <ChevronDown
                aria-hidden="true"
                className="size-4 shrink-0 text-muted-foreground transition-transform"
              />
            </CollapsibleTrigger>
          </h2>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-8 shrink-0 text-muted-foreground"
            aria-label="Dismiss Get started"
            onClick={onDismiss}
          >
            <X aria-hidden="true" />
          </Button>
        </div>
        {/* There before it has words, or a screen reader may miss them. */}
        <output className="block text-sm font-medium">
          {isFinished && (
            <span className="block px-3 pb-2">
              All done. Your organization is ready.
            </span>
          )}
        </output>
        <CollapsibleContent className="flex flex-col gap-2 px-3 pb-3">
          {/* The heading says it in words. */}
          <Progress
            aria-hidden="true"
            value={(done / steps.length) * 100}
            className="h-1.5"
          />
          <ol className="flex flex-col gap-1">
            {steps.map((step) => (
              <FirstStepItem key={step.step} {...step} />
            ))}
          </ol>
        </CollapsibleContent>
      </Collapsible>
    </section>
  );
}
