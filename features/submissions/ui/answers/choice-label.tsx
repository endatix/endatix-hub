import {
  choiceLabelText,
  type ChoiceLabelSource,
} from "@/lib/questions/choice-label-text";
import { ISurvey } from "survey-core";
import { AuthorText } from "../details/piped-text";

interface ChoiceLabelProps {
  /** The choice (or matrix row / column, rating value) as SurveyJS hands it out. */
  item: ChoiceLabelSource;
  survey: ISurvey | null | undefined;
  className?: string;
}

/**
 * A selected choice the way the respondent saw it: the author's label as
 * sanitized inline rich text, its stored images shown through signed reads.
 * A label that shows nothing (an image Hub will not load) reads as its plain
 * text, alt text or value instead of a blank.
 */
export function ChoiceLabel({
  item,
  survey,
  className,
}: Readonly<ChoiceLabelProps>) {
  return (
    <AuthorText
      value={item.text ?? ""}
      survey={survey ?? null}
      fallback={choiceLabelText(item)}
      className={className}
    />
  );
}
