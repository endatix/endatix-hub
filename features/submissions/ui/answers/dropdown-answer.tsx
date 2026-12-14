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

/** Lets a rich label (an image up to 40px, or wrapped text) grow the trigger instead of being clipped. */
const RICH_TRIGGER =
  "w-auto min-w-[180px] whitespace-normal data-[size=default]:h-auto data-[size=default]:min-h-9 *:data-[slot=select-value]:line-clamp-none";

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
        <SelectTrigger className={cn(RICH_TRIGGER, className)}>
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
