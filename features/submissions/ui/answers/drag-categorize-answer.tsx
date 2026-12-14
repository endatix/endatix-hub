import { StoragePresignedImage } from "@/features/asset-storage/client";
import {
  DragCategorizeAnswer,
  type RenderDragCategorizeImage,
  type RenderDragCategorizeLabel,
} from "@/lib/questions/drag-categorize/drag-categorize.answer";
import type { ISurvey, Question } from "survey-core";
import { AuthorText } from "../details/piped-text";

interface RichDragCategorizeAnswerProps {
  question: Question;
  className?: string;
}

const presignedImage: RenderDragCategorizeImage = (image) => (
  <StoragePresignedImage {...image} />
);

function authorLabel(survey: ISurvey | null): RenderDragCategorizeLabel {
  return function AuthorLabel({ text, fallback }) {
    return (
      <AuthorText
        value={text}
        survey={survey}
        fallback={fallback}
        typedWhenBlank
      />
    );
  };
}

/**
 * A drag-categorize answer with each label as the respondent saw it: the
 * author's zone titles and item captions as sanitized rich text, stored images
 * and item images through signed reads. An item carried forward from another
 * answer is the respondent's own text, so `AuthorText` shows it as plain text,
 * never as HTML; a value that is only markup shows as typed rather than as an
 * empty badge.
 */
export function RichDragCategorizeAnswer({
  question,
  className,
}: Readonly<RichDragCategorizeAnswerProps>) {
  return (
    <DragCategorizeAnswer
      question={question}
      className={className}
      renderLabel={authorLabel(question.survey ?? null)}
      renderImage={presignedImage}
    />
  );
}
