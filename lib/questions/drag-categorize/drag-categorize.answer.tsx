import { Badge } from "@/components/ui/badge";
import { labelText } from "@/lib/questions/choice-label-text";
import { cn } from "@/lib/utils";
import { Minus } from "lucide-react";
import React from "react";
import type { Question } from "survey-core";
import {
  resolveAnswerZones,
  type AnswerItemDisplay,
  type AnswerZoneDisplay,
} from "./utils";

/** A zone title or item caption as the definition holds it, and its plain-text stand-in. */
export interface DragCategorizeLabel {
  /** The label as stored: may hold author HTML, or a respondent's carried-forward text. */
  text: string;
  /** What to show when `text` shows nothing: its text, else its alt text. */
  fallback: string;
}

interface DragCategorizeAnswerProps extends React.HtmlHTMLAttributes<HTMLDivElement> {
  question: Question;
  /** Renders a label; plain text (`fallback`) unless the caller can tell author text apart. */
  renderLabel?: (label: DragCategorizeLabel) => React.ReactNode;
}

const plainLabel = ({ fallback }: DragCategorizeLabel) => fallback;

/**
 * Read-only submission view: each zone with the items the respondent
 * dropped into it. Unplaced items are omitted — they carry no answer.
 *
 * Zone and item resolution is shared with the PDF viewer so the two cannot
 * disagree about what an answer looks like. Labels read as plain text
 * (`labelText`), as the PDF reads them through `pdfPlainText`, unless
 * `renderLabel` shows them richer.
 */
export const DragCategorizeAnswer = ({
  question,
  className,
  renderLabel = plainLabel,
  ...props
}: DragCategorizeAnswerProps) => {
  const zones = resolveAnswerZones(question);

  if (zones.length === 0) {
    return <Minus className="h-4 w-4" />;
  }

  return (
    <div className={cn("flex w-full flex-col gap-3", className)} {...props}>
      {zones.map((zone) => (
        <ZoneAnswer key={zone.value} zone={zone} renderLabel={renderLabel} />
      ))}
    </div>
  );
};

interface ZoneAnswerProps {
  zone: AnswerZoneDisplay;
  renderLabel: NonNullable<DragCategorizeAnswerProps["renderLabel"]>;
}

const ZoneAnswer = ({ zone, renderLabel }: ZoneAnswerProps) => (
  <div className="flex flex-col gap-1.5">
    <p className="text-sm font-medium text-muted-foreground">
      {renderLabel({
        text: zone.title,
        fallback: labelText(zone.title) || zone.value,
      })}
    </p>
    {zone.items.length === 0 ? (
      <Minus className="h-4 w-4" />
    ) : (
      <div className="flex flex-row flex-wrap gap-2">
        {zone.items.map((item) => (
          <ItemBadge key={item.value} item={item} renderLabel={renderLabel} />
        ))}
      </div>
    )}
  </div>
);

interface ItemBadgeProps {
  item: AnswerItemDisplay;
  renderLabel: ZoneAnswerProps["renderLabel"];
}

const ItemBadge = ({ item, renderLabel }: ItemBadgeProps) => (
  <Badge
    variant="outline"
    className="flex flex-row items-center gap-2 text-sm font-medium"
  >
    {item.imageUrl && (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={item.imageUrl}
        alt={labelText(item.text)}
        className="h-6 w-6 object-contain"
      />
    )}
    {renderLabel({ text: item.text, fallback: labelText(item.text) })}
  </Badge>
);

export default DragCategorizeAnswer;
