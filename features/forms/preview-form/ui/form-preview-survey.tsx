"use client";

import { useMemo } from "react";
import "survey-core/survey-core.css";
import { Survey } from "survey-react-ui";
import {
  RichTextImageDisplay,
  useRespondentImagePass,
} from "@/features/asset-storage/client";
import { LanguageSelector } from "@/features/public-form";
import { DesignerRuntimeProvider } from "@/lib/designer-runtime";
import { useRichText } from "@/lib/survey-features/rich-text";
import { useLoopAwareSummaryTable } from "@/lib/survey-features/summary-table";
import { usePreviewModel, type PreviewContent } from "./use-preview-model";

function Pending({ failed }: Readonly<{ failed: boolean }>) {
  if (failed)
    return (
      <p role="alert">The preview could not load. Close it and try again.</p>
    );
  return <p role="status">Loading the form…</p>;
}

function PreviewSurvey(props: Readonly<PreviewContent>) {
  const mounted = usePreviewModel(props);
  const model = mounted && "model" in mounted ? mounted.model : null;
  useRichText(model, { renderImage: useRespondentImagePass() });
  useLoopAwareSummaryTable(model);
  const locales = useMemo(() => model?.getUsedLocales() ?? [], [model]);

  if (!model) return <Pending failed={mounted !== null} />;
  return (
    <>
      <LanguageSelector availableLocales={locales} surveyModel={model} />
      <RichTextImageDisplay preloadFrom={model}>
        <Survey model={model} />
      </RichTextImageDisplay>
    </>
  );
}

/**
 * The form as a respondent sees it, for a signed-in person to try. Nothing listens to its
 * answers and its files stay in the browser, so nothing is written.
 */
export function FormPreviewSurvey(props: Readonly<PreviewContent>) {
  const scope = useMemo(() => ({ formId: props.formId }), [props.formId]);
  return (
    <DesignerRuntimeProvider initialState={scope}>
      <PreviewSurvey {...props} />
    </DesignerRuntimeProvider>
  );
}
