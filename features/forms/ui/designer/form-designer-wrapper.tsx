"use client";

import { useFormEditorHeader } from "../editor/use-form-editor-header.hook";
import FormEditorHeader from "../editor/form-editor-header";
import FormEditorContainer from "../editor/form-editor-container";
import FormEditorWithChat from "../editor/form-editor-with-chat";
import { DesignSurveyProvider } from "@/lib/survey-features/designer/design-survey.context";
import { ICreatorOptions } from "survey-creator-core";
import type { Route } from "next";
import { useRouter } from "next/navigation";
import { useState, useCallback, useRef } from "react";
import { useFormAssistant } from "@/features/forms/use-cases/design-form/form-assistant.context";
import type { FormDesignReturn } from "../../form-workspace";
import {
  DraftSessionProvider,
  useDraftSession,
} from "../../edit-draft/draft-session";
import { settleDraft } from "../../edit-draft/settle-draft";
import type { EditorDraft } from "../../edit-draft/load-designer-document.server";
import type { DesignerAudience } from "../editor/form-editor";

export interface FormDesignerWrapperProps {
  formId: string;
  /** The live definition to edit and save by hand; `null` when `draft` is set. */
  formJson: object | null;
  /** The form's draft, saved as the author works. */
  draft?: EditorDraft;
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
  "draft"
> {
  isCurrentThemeModified: boolean;
  setIsCurrentThemeModified: (value: boolean) => void;
  formSaveHandlerRef: React.RefObject<(() => Promise<void>) | null>;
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
    await formSaveHandlerRef.current?.();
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

  const controller = useDraftSession()?.controller;
  const headerState = useFormEditorHeader({
    formId,
    initialFormName: formName,
    isCurrentThemeModified,
    onSave: handleSave,
    onNavigateBack: handleNavigateBack,
    settleDraft: controller && (() => settleDraft(controller)),
  });

  return (
    <div className="flex h-full flex-col">
      <FormEditorHeader
        {...headerState}
        isCurrentThemeModified={isCurrentThemeModified}
        isPublic={isPublic}
        backLabel={`Back to ${designReturn?.label ?? "Overview"}`}
      />
      {isAssistantEnabled ? (
        <FormEditorWithChat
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
        />
      ) : (
        <FormEditorContainer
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
        />
      )}
    </div>
  );
}

export default function FormDesignerWrapper({
  draft,
  ...props
}: Readonly<FormDesignerWrapperProps>) {
  const [isCurrentThemeModified, setIsCurrentThemeModified] = useState(false);
  const formSaveHandlerRef = useRef<(() => Promise<void>) | null>(null);

  const content = (
    <FormDesignerContent
      {...props}
      isCurrentThemeModified={isCurrentThemeModified}
      setIsCurrentThemeModified={setIsCurrentThemeModified}
      formSaveHandlerRef={formSaveHandlerRef}
    />
  );
  return (
    <DesignSurveyProvider>
      {draft ? (
        <DraftSessionProvider key={draft.scope} draft={draft}>
          {content}
        </DraftSessionProvider>
      ) : (
        content
      )}
    </DesignSurveyProvider>
  );
}
