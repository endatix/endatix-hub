import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { htmlSanitizer } from "@/lib/utils/html-sanitizer";
import type { ChoiceLabelSource } from "@/lib/questions/choice-label-text";
import { ItemValue, QuestionMatrixModel } from "survey-core";
import { ChoiceLabel } from "./choice-label";
import { ValueTooltip } from "./value-tooltip";

interface MatrixAnswerProps {
  question: Partial<QuestionMatrixModel>;
  className?: string;
}

interface IMatrixAnswer {
  rowKey: string;
  row: ChoiceLabelSource;
  column: ChoiceLabelSource;
}

const MatrixAnswer = ({ question, className }: MatrixAnswerProps) => {
  const matrixAnswers = (() => {
    if (!question.rows || !question.columns) {
      return [];
    }

    const answers: Array<IMatrixAnswer> = [];
    question.rows.forEach((row: ItemValue, index: number) => {
      if (!question?.value || !question?.columns) {
        return;
      }
      const answer = question.value[row.value];
      const column = question.columns.find(
        (c: ItemValue) => c.value === answer,
      );

      if (column) {
        answers.push({
          rowKey: String(row.value),
          row: row.hasText
            ? row
            : { text: `Row ${index + 1}`, value: row.value },
          column,
        });
      }
    });

    return answers;
  })();

  if (!matrixAnswers || matrixAnswers.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        <em>No answer</em>
      </p>
    );
  }

  return (
    <div className={cn("w-full min-w-0 overflow-x-auto", className)}>
      <Table className="table-auto">
        <TableCaption>
          Answers for the &quot;
          {htmlSanitizer.toPlainText(question.title ?? "")}&quot; question
        </TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead className="w-1/3 break-words whitespace-normal">
              Question
            </TableHead>
            <TableHead className="break-words whitespace-normal">
              Answer
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {matrixAnswers.map((answer) => (
            <TableRow key={answer.rowKey}>
              <TableCell className="font-medium break-words whitespace-normal">
                <ChoiceLabel item={answer.row} survey={question.survey} />
              </TableCell>
              <TableCell className="break-words whitespace-normal">
                <div className="flex items-start gap-2">
                  <ChoiceLabel item={answer.column} survey={question.survey} />
                  <ValueTooltip value={String(answer.column.value)} />
                </div>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
};

export default MatrixAnswer;
