import type { ChoiceLabelSource } from "@/lib/questions/choice-label-text";
import { cn } from "@/lib/utils";
import { GripVertical, Minus } from "lucide-react";
import { ItemValue, Question } from "survey-core";
import { ChoiceLabel } from "./choice-label";

interface RankingAnswerProps extends React.HtmlHTMLAttributes<HTMLDivElement> {
  question: Question;
}

function rankedChoice(question: Question, value: string): ChoiceLabelSource {
  const choice = ItemValue.getItemByValue(question.choices ?? [], value);
  return choice ?? { text: String(value), value };
}

const RankingAnswer = ({
  question,
  className,
  ...props
}: RankingAnswerProps) => {
  const rankedAnswers: string[] = question.value;
  return (
    <div className={cn("flex flex-col", className)} {...props}>
      {rankedAnswers.length > 0 ? (
        rankedAnswers.map((answer) => (
          <div key={answer} className="flex items-center text-sm">
            <GripVertical className="h-4 w-4 cursor-not-allowed text-muted-foreground" />
            <ChoiceLabel
              className="pl-2"
              item={rankedChoice(question, answer)}
              survey={question.survey}
            />
          </div>
        ))
      ) : (
        <Minus className="h-4 w-4" />
      )}
    </div>
  );
};

export default RankingAnswer;
