import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { htmlSanitizer } from "@/lib/utils/html-sanitizer";
import { QuestionBooleanModel } from "survey-core";

interface BooleanAnswerProps {
  question: QuestionBooleanModel;
  className?: string;
}

const BooleanAnswer = ({ question, className }: BooleanAnswerProps) => {
  return (
    <div className={cn(className, "flex flex-row items-center gap-2")}>
      <Label htmlFor={question.name}>
        {htmlSanitizer.toPlainText(question.labelFalse)}
      </Label>
      <Switch id={question.name} disabled checked={question.value} />
      <Label htmlFor={question.name}>
        {htmlSanitizer.toPlainText(question.labelTrue)}
      </Label>
    </div>
  );
};

export default BooleanAnswer;
