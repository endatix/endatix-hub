"use client";

import {
  RichTextImageDisplay,
  useStorageReadRuntime,
  useStorageView,
} from "@/features/asset-storage/client";
import { useSurveyModel } from "@/features/public-form/ui/use-survey-model.hook";
import { useDesignerRuntime } from "@/lib/designer-runtime";
import { registerAudioQuestion } from "@/lib/questions/audio-recorder";
import { cn } from "@/lib/utils";
import { useSurveyExtensions } from "@/lib/survey-extensions/ui/use-survey-extensions";
import { RichText } from "@/components/common/rich-text";
import { CustomQuestion } from "@/services/api";
import { EyeOff } from "lucide-react";
import { useCallback, useEffect } from "react";
import { Question } from "survey-core";
import { getQuestionNumber } from "../../submission-utils";
import AnswerViewer from "../answers/answer-viewer";
import type { SubmissionNavPage } from "./submission-details-nav";
import {
  useSubmissionDetails,
  useSubmissionDetailsViewOptions,
} from "./submission-details-context";

registerAudioQuestion();

interface SubmissionAnswersProps {
  customQuestions: CustomQuestion[];
}

export function SubmissionAnswers({
  customQuestions,
}: Readonly<SubmissionAnswersProps>) {
  const { submission, submissionNavPages } = useSubmissionDetails();
  const designerRuntime = useDesignerRuntime();
  const formId = submission.formId;
  const formDefinition = submission.formDefinition?.jsonData ?? "";
  const getRuntimeState = useCallback(() => {
    return designerRuntime.stateRef.current;
  }, [designerRuntime]);
  const { isReady: isExtensionsReady, onModelCreated } = useSurveyExtensions({
    formJson: formDefinition,
    runtimeDeps: {
      getRuntimeState,
    },
  });
  const { surveyModel, error } = useSurveyModel({
    formId,
    definition: formDefinition,
    submission,
    customQuestions: customQuestions.map((q: CustomQuestion) => q.jsonData),
    onModelCreated,
  });

  const getReadRuntime = useStorageReadRuntime({ formId });
  const { setSurveyModel } = useSubmissionDetails();
  const { prefetchPrivateReadUrlsForModel } = useStorageView({
    getReadRuntime,
  });

  useEffect(() => {
    setSurveyModel(surveyModel);
  }, [surveyModel, setSurveyModel]);

  useEffect(() => {
    if (!surveyModel) {
      return;
    }
    void prefetchPrivateReadUrlsForModel(surveyModel);
  }, [surveyModel, prefetchPrivateReadUrlsForModel]);

  useEffect(() => {
    if (!surveyModel) {
      return;
    }

    surveyModel.showQuestionNumbers = true;
  }, [surveyModel]);

  if (error) {
    return <ErrorView />;
  }

  if (!isExtensionsReady || !surveyModel) {
    return <div>Loading...</div>;
  }

  return (
    <RichTextImageDisplay>
      <div className="space-y-12">
        {submissionNavPages.map((page, pageIndex) => (
          <AnswerPage
            key={page.pageName}
            page={page}
            pageNumber={pageIndex + 1}
          />
        ))}
      </div>
    </RichTextImageDisplay>
  );
}

function AnswerPage({
  page,
  pageNumber,
}: Readonly<{ page: SubmissionNavPage; pageNumber: number }>) {
  return (
    <div id={`page-${page.pageName}`} className="space-y-6">
      <AnswerPageHeading page={page} pageNumber={pageNumber} />
      {page.questions.map((q) => (
        <SubmissionItemCard
          key={q.question.id}
          question={q.question}
          isInvisible={q.isInvisible}
        />
      ))}
    </div>
  );
}

function AnswerPageHeading({
  page,
  pageNumber,
}: Readonly<{ page: SubmissionNavPage; pageNumber: number }>) {
  return (
    <div className="mb-4 flex items-center gap-4">
      <PageNumberBadge page={page} pageNumber={pageNumber} />
      <div className="flex items-center gap-2">
        <h2 className="text-2xl font-black tracking-tight text-foreground">
          {page.pageTitle}
        </h2>
        {page.isPageInvisible && <InvisiblePageBadge />}
      </div>
    </div>
  );
}

function PageNumberBadge({
  page,
  pageNumber,
}: Readonly<{ page: SubmissionNavPage; pageNumber: number }>) {
  return (
    <div
      className={cn(
        "flex h-10 w-10 items-center justify-center rounded-md text-sm font-bold text-white",
        page.isPageInvisible ? "bg-slate-400" : "bg-primary",
      )}
    >
      {pageNumber}
    </div>
  );
}

function InvisiblePageBadge() {
  return (
    <span className="flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-500 dark:bg-slate-800 dark:text-slate-400">
      <EyeOff className="size-3" />
      Invisible
    </span>
  );
}

interface SubmissionItemCardProps {
  question: Question;
  isInvisible: boolean;
}

const selectedQuestionCardClass = "selected ring-2 ring-primary/80 ring-inset";

function QuestionHeading({
  question,
  className,
}: Readonly<{ question: Question; className?: string }>) {
  return (
    <h3
      className={cn(
        "text-lg font-bold tracking-tight text-foreground",
        className,
      )}
    >
      <RichText html={question.title ?? ""} />
    </h3>
  );
}

const SubmissionItemCard = ({
  question,
  isInvisible,
}: Readonly<SubmissionItemCardProps>) => {
  const { highlightedQuestionName } = useSubmissionDetails();
  const { viewOptions } = useSubmissionDetailsViewOptions();
  const isSelected = highlightedQuestionName === question.name;
  const questionLabel =
    getQuestionNumber(question) > 0
      ? `Question #${getQuestionNumber(question)}`
      : "Question";

  if (isInvisible && !viewOptions.showInvisibleItems) {
    return null;
  }

  if (isInvisible) {
    return (
      <article
        id={`${question.name}`}
        className={cn(
          "rounded-md border border-slate-200/40 bg-surface-container-lowest p-4 transition-colors hover:border-primary sm:p-8 dark:border-slate-700/40 dark:bg-surface-container-low",
          isSelected && selectedQuestionCardClass,
        )}
        data-selected={isSelected ? true : undefined}
      >
        <div className="flex items-start justify-between">
          <div className="space-y-1">
            <span className="text-[10px] font-bold tracking-wider text-primary uppercase">
              {questionLabel} • {question.getType()}
            </span>
            <QuestionHeading question={question} />
          </div>
        </div>
        <div className="mt-4 rounded-md border border-slate-100 bg-surface-container-low p-3 sm:p-5 dark:border-slate-800 dark:bg-surface-container">
          <div className="flex items-center gap-2">
            <EyeOff className="h-4 w-4 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">
              This question was not visible in the survey.
            </p>
          </div>
        </div>
      </article>
    );
  }

  return (
    <article
      id={`${question.name}`}
      className={cn(
        "rounded-md border border-slate-200/40 bg-surface-container-lowest p-4 transition-colors hover:border-primary sm:p-8 dark:border-slate-700/40 dark:bg-surface-container-low",
        isSelected && selectedQuestionCardClass,
      )}
      data-selected={isSelected ? true : undefined}
    >
      <div className="mb-4 flex items-start justify-between">
        <div className="space-y-1">
          <span className="text-[10px] font-bold tracking-wider text-primary uppercase">
            {questionLabel} • {question.getType()}
          </span>
          <QuestionHeading question={question} className="leading-snug" />
        </div>
      </div>
      <div className="rounded-md border border-slate-100 bg-surface-container-low p-3 sm:p-5 dark:border-slate-800 dark:bg-surface-container">
        <AnswerViewer
          key={question.id}
          forQuestion={question}
          className="w-full min-w-0"
        />
      </div>
    </article>
  );
};

const ErrorView = () => {
  return <div>Error loading submission answers</div>;
};
