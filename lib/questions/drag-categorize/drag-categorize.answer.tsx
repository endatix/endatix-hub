import { Badge } from "@/components/ui/badge";
import { labelText } from "@/lib/questions/choice-label-text";
import { cn } from "@/lib/utils";
import { Minus } from "lucide-react";
import React from "react";
import type { Question } from "survey-core";
import {
  itemLabel,
  resolveAnswerZones,
  zoneLabel,
  type AnswerItemDisplay,
  type AnswerZoneDisplay,
  type DragCategorizeLabel,
} from "./utils";

export type RenderDragCategorizeLabel = (
  label: DragCategorizeLabel,
) => React.ReactNode;

/** An item's `imageUrl`, with the alt text and box the badge gives it. */
export interface DragCategorizeImage {
  src: string;
  alt: string;
  className: string;
}

export type RenderDragCategorizeImage = (
  image: DragCategorizeImage,
) => React.ReactNode;

interface DragCategorizeAnswerProps extends React.HtmlHTMLAttributes<HTMLDivElement> {
  question: Question;
  /** Renders a label; plain text (`fallback`) unless the caller can tell author text apart. */
  renderLabel?: RenderDragCategorizeLabel;
  /** Renders an item image, so the caller decides how a stored image is read. */
  renderImage: RenderDragCategorizeImage;
}

interface Renderers {
  label: RenderDragCategorizeLabel;
  image: RenderDragCategorizeImage;
}

const plainLabel = ({ fallback }: DragCategorizeLabel) => fallback;

/**
 * Read-only submission view: each zone with the items the respondent
 * dropped into it. Unplaced items are omitted — they carry no answer.
 *
 * Zone and item resolution is shared with the PDF viewer so the two cannot
 * disagree about what an answer looks like. Labels read as their plain-text
 * fallback (`zoneLabel`, `itemLabel`: visible text, else alt text) unless
 * `renderLabel` shows them richer; telling a respondent's value apart needs
 * the survey, which `renderLabel` and the PDF's `pdfLabelText` have.
 */
export const DragCategorizeAnswer = ({
  question,
  className,
  renderLabel = plainLabel,
  renderImage,
  ...props
}: DragCategorizeAnswerProps) => {
  const zones = resolveAnswerZones(question);

  if (zones.length === 0) {
    return <Minus className="h-4 w-4" />;
  }

  return (
    <div className={cn("flex w-full flex-col gap-3", className)} {...props}>
      {zones.map((zone) => (
        <ZoneAnswer
          key={zone.value}
          zone={zone}
          render={{ label: renderLabel, image: renderImage }}
        />
      ))}
    </div>
  );
};

interface ZoneAnswerProps {
  zone: AnswerZoneDisplay;
  render: Renderers;
}

const ZoneAnswer = ({ zone, render }: Readonly<ZoneAnswerProps>) => (
  <div className="flex flex-col gap-1.5">
    <p className="text-sm font-medium text-muted-foreground">
      {render.label(zoneLabel(zone))}
    </p>
    {zone.items.length === 0 ? (
      <Minus className="h-4 w-4" />
    ) : (
      <div className="flex flex-row flex-wrap gap-2">
        {zone.items.map((item) => (
          <ItemBadge key={item.value} item={item} render={render} />
        ))}
      </div>
    )}
  </div>
);

interface ItemBadgeProps {
  item: AnswerItemDisplay;
  render: Renderers;
}

const ItemBadge = ({ item, render }: Readonly<ItemBadgeProps>) => (
  <Badge
    variant="outline"
    className="flex flex-row items-center gap-2 text-sm font-medium"
  >
    {item.imageUrl &&
      render.image({
        src: item.imageUrl,
        alt: labelText(item.text),
        className: "h-6 w-6 object-contain",
      })}
    {render.label(itemLabel(item))}
  </Badge>
);

export default DragCategorizeAnswer;
