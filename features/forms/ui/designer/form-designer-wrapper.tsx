"use client";

import { useFormEditorHeader } from "../editor/use-form-editor-header.hook";
import FormEditorHeader from "../editor/form-editor-header";
import { PublishForm } from "../../publish-form/ui/publish-form";
import { PublicationDiagnostics } from "../../publish-form/ui/publication-diagnostics";
import { DraftDiagnostics } from "@/lib/survey-features/form-diagnostics/ui/diagnostic-checks";
import FormEditorContainer from "../editor/form-editor-container";
import FormEditorWithChat from "../editor/form-editor-with-chat";
import { DesignSurveyProvider } from "@/lib/survey-features/designer/design-survey.context";
import { ICreatorOptions } from "survey-creator-core";
import type { Route } from "next";
import { useRouter } from "next/navigation";
import { useState, useCallback, useRef } from "react";
import { useFormAssistant } from "@/features/forms/use-cases/design-form/form-assistant.context";
import type { FormDesignReturn } from "../../form-workspace";
import type { DesignerAudience } from "../editor/form-editor";
import { DraftEditorProvider, LegacyScope, useEditorDraft } from "../../edit-draft/draft-editor-context";
import type { EditorSource } from "../../edit-draft/editor-source.server";
import { LegacyEditorSource } from "./legacy-editor-source";
import { EditorComposerProvider } from "../chat/composer-input";

export interface FormDesignerWrapperProps {
  formId: string;
  source: EditorSource;
  formName: string;
  options?: ICreatorOptions;
  themeId?: string;
  isPublic?: boolean;
  formIsEnabled?: boolean;
  /** The workspace page the designer was opened from; Back returns there. */
  designReturn?: FormDesignReturn;
  audience?: DesignerAudience | null;
}

interface FormDesignerContentProps extends Omit<
  FormDesignerWrapperProps,
  "source"
> {
  formJson: object | null;
  isCurrentThemeModified: boolean;
  setIsCurrentThemeModified: (value: boolean) => void;
  formSaveHandlerRef: React.RefObject<(() => Promise<void>) | null>;
}

function DraftEditingSurface({children}: Readonly<{children: React.ReactNode}>) {
  const paused = useEditorDraft()?.view.status === "conflict";
  return <div inert={paused} className="contents">{children}</div>;
}

function FormDesignerContent({
  formId,
  formJson,
  formName,
  options,
  themeId,
  isPublic,
  formIsEnabled,
  designReturn,
  audience,
  isCurrentThemeModified,
  setIsCurrentThemeModified,
  formSaveHandlerRef,
}: Readonly<FormDesignerContentProps>) {
  const router = useRouter();
  const { isAssistantEnabled } = useFormAssistant();

  const handleSave = useCallback(async () => {
    if (formSaveHandlerRef.current) {
      await formSaveHandlerRef.current();
    }
  }, [formSaveHandlerRef]);

  const setSaveHandler = useCallback(
    (handler: () => Promise<void>) => {
      formSaveHandlerRef.current = handler;
    },
    [formSaveHandlerRef],
  );

  const backHref = designReturn?.href ?? (`/forms/${formId}` as Route);
  const handleNavigateBack = useCallback(() => {
    router.push(backHref);
  }, [router, backHref]);

  const headerState = useFormEditorHeader({
    formId,
    initialFormName: formName,
    isCurrentThemeModified,
    onSave: handleSave,
    onNavigateBack: handleNavigateBack,
  });

  const Editor = isAssistantEnabled ? FormEditorWithChat : FormEditorContainer;
  return (
    <div className="isolate flex h-full flex-col">
      <FormEditorHeader
        publishControl={<PublishForm formId={formId} name={headerState.name} pendingTheme={isCurrentThemeModified} presets={audience?.variables.variablePresets} />}
        {...headerState}
        isCurrentThemeModified={isCurrentThemeModified}
        isPublic={isPublic}
        backLabel={`Back to ${designReturn?.label ?? "Overview"}`}
      />
      <DraftEditingSurface><Editor
          formId={formId}
          formJson={formJson}
          formName={formName}
          options={options}
          themeId={themeId}
          isPublic={isPublic}
          formIsEnabled={formIsEnabled}
          audience={audience}
          onThemeModificationChange={setIsCurrentThemeModified}
          onSaveHandlerReady={setSaveHandler}
        /></DraftEditingSurface>
    </div>
  );
}

function useEditorContent(props: Omit<FormDesignerWrapperProps, "source">) {
  const [themeModified, setThemeModified] = useState(false);
  const formSaveHandlerRef = useRef<(() => Promise<void>) | null>(null);
  const editor = (formJson: object | null) => <FormDesignerContent {...props} formJson={formJson}
    isCurrentThemeModified={themeModified} setIsCurrentThemeModified={setThemeModified} formSaveHandlerRef={formSaveHandlerRef} />;
  return { editor, themeModified };
}

function ScopedFormDesigner({source: refreshed, ...props}: Readonly<FormDesignerWrapperProps>) {
  const [source] = useState(refreshed);
  const { editor, themeModified } = useEditorContent(props);
  return (
    <DesignSurveyProvider>
      {source.kind !== refreshed.kind && (
        <p role="alert">The editor mode changed. Save or download your local changes before reopening the designer.</p>
      )}
      {source.kind === "active" ? (
        <LegacyScope.Provider value={source.scope}>
          <LegacyEditorSource themeModified={themeModified} frozen={refreshed.kind !== "active"} source={refreshed.kind === "active" ? refreshed.formJson : source.formJson}>{editor}</LegacyEditorSource>
        </LegacyScope.Provider>
      ) : (
        <DraftEditorProvider key={source.scope} formId={props.formId} {...source} canPublish={refreshed.kind === "draft" && refreshed.canPublish}>
          {document => <DraftDiagnostics.Provider value={refreshed.kind === "draft" ? PublicationDiagnostics : null}>{editor(document)}</DraftDiagnostics.Provider>}
        </DraftEditorProvider>
      )}
    </DesignSurveyProvider>
  );
}

export default function FormDesignerWrapper(props: Readonly<FormDesignerWrapperProps>) {
  return <EditorComposerProvider key={props.source.scope}><ScopedFormDesigner {...props} /></EditorComposerProvider>;
}
