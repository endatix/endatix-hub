import { cn } from "@/lib/utils";
import { Minus, Star } from "lucide-react";
import React from "react";
import { ItemValue, Question } from "survey-core";
import { ChoiceLabel } from "./choice-label";

interface RatingAnswerProps extends React.HTMLAttributes<HTMLDivElement> {
  question: Question;
}

const STAR = "h-4 w-4 text-primary cursor-not-allowed opacity-70";

/** The picked rate value's label, when the author gave it one of its own. */
function RatingLabel({ question }: Readonly<{ question: Question }>) {
  const item = ItemValue.getItemByValue(
    question.rateValues ?? [],
    question.value,
  );
  return item?.hasText ? (
    <ChoiceLabel item={item} survey={question.survey} className="text-sm" />
  ) : null;
}

const RatingAnswer: React.FC<RatingAnswerProps> = ({ question, ...props }) => {
  const minRating = question.rateMin;
  const maxRating = question.rateMax;
  const ratingStep = question.rateStep;
  const ratingValue = question?.value ?? 0;
  const ratingText = `${ratingValue} out of ${maxRating}`;
  const ratingScale = Array.from(
    { length: (maxRating - minRating) / ratingStep + 1 },
    (_, i) => minRating + i * ratingStep,
  );

  if (question.value === undefined) {
    return <Minus className="h-4 w-4" />;
  }

  return (
    <div
      {...props}
      className={cn("flex flex-col items-start gap-2", props.className)}
    >
      <div className="flex justify-start gap-1">
        {ratingScale.map((scale) => (
          <Star
            key={scale}
            className={cn(STAR, scale <= ratingValue && "fill-primary")}
          />
        ))}
      </div>
      <RatingLabel question={question} />
      <p className="text-xs text-muted-foreground">{ratingText}</p>
    </div>
  );
};

export default RatingAnswer;
