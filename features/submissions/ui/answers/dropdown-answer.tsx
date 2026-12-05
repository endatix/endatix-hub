import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { ChoiceLabelSource } from "@/lib/questions/choice-label-text";
import { cn } from "@/lib/utils";
import { Minus } from "lucide-react";
import { useEffect, useState } from "react";
import { QuestionDropdownModel } from "survey-core";
import { ChoiceLabel } from "./choice-label";

interface DropdownAnswerProps {
  question: QuestionDropdownModel;
  className?: string;
}

function resolveSelected(question: QuestionDropdownModel): ChoiceLabelSource {
  const { selectedItem, value } = question;
  return { text: selectedItem?.text ?? String(value ?? ""), value };
}

const DropdownAnswer = ({ question, className }: DropdownAnswerProps) => {
  const [selected, setSelected] = useState(() => resolveSelected(question));

  useEffect(() => {
    const syncSelected = () => {
      setSelected(resolveSelected(question));
    };
    question.onItemValuePropertyChanged.add(syncSelected);

    return () => {
      question.onItemValuePropertyChanged.remove(syncSelected);
    };
  }, [question]);

  const selectedValue = question.value;

  if (question && selectedValue) {
    const label = <ChoiceLabel item={selected} survey={question.survey} />;
    return (
      <Select disabled>
        <SelectTrigger
          className={cn("h-auto min-h-9 w-auto min-w-[180px]", className)}
        >
          <SelectValue placeholder={label} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={String(selectedValue)}>{label}</SelectItem>
        </SelectContent>
      </Select>
    );
  } else {
    return <Minus className="h-4 w-4" />;
  }
};

export default DropdownAnswer;
