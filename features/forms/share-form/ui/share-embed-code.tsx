"use client";

import { useState } from "react";
import { ChevronDown, Code } from "lucide-react";
import { ShareLinkRowHeader } from "@/components/common/share-link-row";
import CopyToClipboard from "@/components/copy-to-clipboard";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Textarea } from "@/components/ui/textarea";
import { getEmbedCode, type EmbedHeightMode } from "../share-links";

const HEIGHT_MODE_OPTIONS: ReadonlyArray<{
  value: EmbedHeightMode;
  title: string;
  description: string;
}> = [
  {
    value: "auto",
    title: "Auto-resize",
    description:
      "Iframe height matches form content. Recommended for most pages.",
  },
  {
    value: "fill",
    title: "Fill container",
    description:
      "Iframe fills the height of its parent container. Place the script inside a container with a fixed height.",
  },
];

type HeightModeOptionsProps = {
  value: EmbedHeightMode;
  onChange: (value: EmbedHeightMode) => void;
};

function HeightModeOptions({
  value,
  onChange,
}: Readonly<HeightModeOptionsProps>) {
  return (
    <RadioGroup
      value={value}
      onValueChange={(next) => onChange(next as EmbedHeightMode)}
      className="gap-2"
    >
      {HEIGHT_MODE_OPTIONS.map((option) => {
        const inputId = `embed-height-mode-${option.value}`;
        return (
          <div
            key={option.value}
            className="flex items-start gap-2 rounded-md border border-border/60 bg-muted/30 p-3 has-[[data-state=checked]]:border-primary"
          >
            <RadioGroupItem id={inputId} value={option.value} />
            <div className="space-y-1">
              <Label htmlFor={inputId} className="font-normal">
                {option.title}
              </Label>
              <p className="text-xs text-muted-foreground">
                {option.description}
              </p>
            </div>
          </div>
        );
      })}
    </RadioGroup>
  );
}

/** The script that shows the form inside another web page; closed until asked for. */
export function ShareEmbedCode({ formId }: Readonly<{ formId: string }>) {
  const [heightMode, setHeightMode] = useState<EmbedHeightMode>("auto");
  const embedCode = getEmbedCode(formId, heightMode);
  return (
    <Collapsible className="rounded-lg bg-surface-container-low p-4">
      <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
        <ShareLinkRowHeader
          icon={Code}
          title="Embed code"
          description="Paste this code into a web page to show the form there."
        />
        <CollapsibleTrigger asChild>
          <Button variant="outline" size="sm" className="group">
            Show code
            <ChevronDown className="transition-transform group-data-[state=open]:rotate-180" />
          </Button>
        </CollapsibleTrigger>
      </div>
      <CollapsibleContent className="flex flex-col gap-3 pt-3">
        <HeightModeOptions value={heightMode} onChange={setHeightMode} />
        <div className="relative">
          <Textarea
            readOnly
            aria-label="Embed code"
            value={embedCode}
            className="bg-surface-container-lowest pr-10 font-mono text-xs"
            rows={4}
          />
          <CopyToClipboard
            copyValue={embedCode}
            label="Copy embed code"
            className="top-3 right-3 -translate-y-0"
          />
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}
