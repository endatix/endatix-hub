import { RichText } from "@/components/common/rich-text";
import {
  DragCategorizeAnswer,
  type DragCategorizeLabel,
} from "@/lib/questions/drag-categorize/drag-categorize.answer";
import type { ISurvey, Question } from "survey-core";
import { isAuthorText } from "../details/piped-text";

interface RichDragCategorizeAnswerProps {
  question: Question;
  className?: string;
}

/**
 * A drag-categorize answer with each label as the respondent saw it: the
 * author's zone titles and item captions as sanitized rich text, stored images
 * through signed reads. An item carried forward from another answer is the
 * respondent's own text, so it shows literally, never as HTML.
 */
export function RichDragCategorizeAnswer({
  question,
  className,
}: Readonly<RichDragCategorizeAnswerProps>) {
  const survey = question.survey ?? null;
  return (
    <DragCategorizeAnswer
      question={question}
      className={className}
      renderLabel={(label) => <Label label={label} survey={survey} />}
    />
  );
}

function Label({
  label,
  survey,
}: Readonly<{ label: DragCategorizeLabel; survey: ISurvey | null }>) {
  if (isAuthorText(label.text, survey)) {
    return <RichText html={label.text} fallback={label.fallback} />;
  }
  return <span>{label.text}</span>;
}
