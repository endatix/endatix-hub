"use client";

import { useCallback, useMemo, useState } from "react";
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
  return <output style={{ display: "block" }}>Loading the form…</output>;
}

/** What the person is told when they press Complete, or a trigger ends the form. */
function NothingSubmitted() {
  return (
    <output
      style={{
        display: "block",
        position: "sticky",
        top: 0,
        zIndex: 100,
        margin: 0,
        padding: "0.75rem 1rem",
        background: "#fff4d6",
        color: "#3d2c00",
      }}
    >
      This is a preview. Nothing was submitted.
    </output>
  );
}

/** The model, set up as drawn, and whether the person has tried to complete it. */
function useTriedModel(content: PreviewContent) {
  const [tried, setTried] = useState(false);
  const onTried = useCallback(() => setTried(true), []);
  const mounted = usePreviewModel(content, onTried);
  const model = mounted && "model" in mounted ? mounted.model : null;
  useRichText(model, { renderImage: useRespondentImagePass() });
  useLoopAwareSummaryTable(model);
  return { mounted, model, tried };
}

function PreviewSurvey(props: Readonly<PreviewContent>) {
  const { mounted, model, tried } = useTriedModel(props);
  const locales = useMemo(() => model?.getUsedLocales() ?? [], [model]);

  if (!model) return <Pending failed={mounted !== null} />;
  return (
    <>
      {tried ? <NothingSubmitted /> : null}
      <LanguageSelector
        availableLocales={locales}
        surveyModel={model}
        remember={false}
      />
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
