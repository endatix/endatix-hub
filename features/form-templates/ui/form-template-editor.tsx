"use client";

import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { LoadingState } from "@/components/common/loading-state";
import { CreatorImageStorage, useStorageWithCreator } from "@/features/asset-storage/client";
import { useTemplateDiagnostics } from "@/lib/survey-features/form-diagnostics";
import { TelemetryLogger } from "@/features/telemetry";
import { useSurveyLicenseKey } from "@/features/config/survey-license-provider";
import { useDesignerRuntime } from "@/lib/designer-runtime";
import {
  customizeQuestionClassesOnCreator,
  loadBuiltInCustomQuestionClasses,
} from "@/features/forms/ui/editor/survey-creator-custom-questions";
import { CustomQuestionsNotice } from "@/features/forms/ui/editor/custom-questions-notice";
import { useRetryCustomQuestions } from "@/features/forms/ui/editor/use-retry-custom-questions";
import { Result, toActionFailure } from "@/lib/result";
import {
  ALL_EXTENSIONS,
  DATA_LISTS_RUNTIME_EXTENSION_ID,
  useSurveyExtensions,
} from "@/lib/survey-extensions";
import {
  DesignSurveyProvider,
  useSurveyDesigner,
} from "@/lib/survey-features/designer/design-survey.context";
import { JSON_CHANGED_TYPE } from "@/lib/survey-features/json-editor/json-editor-state";
import { useJsonEditor } from "@/lib/survey-features/json-editor/use-json-editor.hook";
import { useRichTextEditing } from "@/lib/survey-features/rich-text";
import {
  SurveyDesignSaveButton,
  SurveyDesignStatusBadge,
  useCreatorJson,
  useCreatorTabUrl,
} from "@/lib/survey-features/survey-design/ui";
import { applyEndatixCreatorTheme } from "@/lib/themes/creator-theme";
import { registerThemes } from "@/lib/themes/survey-theme";
import { useEndatixCreatorTheme } from "@/lib/themes/use-endatix-themes";
import { useMonacoJsonTab } from "@/lib/survey-features/json-editor/use-monaco-json-tab.hook";
import { JsonTabLoading } from "@/lib/survey-features/json-editor/ui/json-tab-loading";
import { useUnmountCleanup } from "@/lib/utils/hooks";
import {
  logJsonEditsNotTracked,
  logMonacoLoadFailure,
} from "@/features/forms/ui/editor/json-tab-telemetry";
import { ArrowLeftIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { slk } from "survey-core";
import "survey-core/i18n";
import "survey-core/survey-core.css";
import {
  ICreatorOptions,
  ModifiedEvent,
  SurveyCreatorModel,
} from "survey-creator-core";
import "survey-creator-core/i18n";
import "survey-creator-core/survey-creator-core.css";
import { SurveyCreator, SurveyCreatorComponent } from "survey-creator-react";
import { updateTemplateJsonAction } from "../application/update-template-json.action";
import { updateTemplateNameAction } from "../application/update-template-name.action";

registerThemes();

export interface FormTemplateEditorProps {
  templateId: string;
  templateJson: object | null;
  templateName: string;
  description?: string;
  options?: ICreatorOptions;
}

const defaultCreatorOptions: ICreatorOptions = {
  showPreview: true,
  showJSONEditorTab: true,
  showTranslationTab: true,
  showDesignerTab: true,
  showLogicTab: true,
  showCreatorThemeSettings: false,
  themeForPreview: "Default",
};

// Template editor intentionally excludes runtime-only extensions (e.g. data-lists)
// because templates are not bound to a form access JWT yet. Re-enable once
// template-scoped access tokens are supported.
const TEMPLATE_EXCLUDED_EXTENSION_IDS: ReadonlySet<string> = new Set([
  DATA_LISTS_RUNTIME_EXTENSION_ID,
]);
const TEMPLATE_EXTENSION_IDS = ALL_EXTENSIONS.filter(
  (extension) => !TEMPLATE_EXCLUDED_EXTENSION_IDS.has(extension.id),
).map((extension) => extension.id);

function FormTemplateEditorContent({
  templateJson,
  templateId,
  templateName,
  options,
}: Readonly<FormTemplateEditorProps>) {
  const slkVal = useSurveyLicenseKey();
  const isCreatorInitializedRef = useRef(false);
  const [hasLoadFailed, setHasLoadFailed] = useState(false);
  const [creator, setCreator] = useState<SurveyCreator | null>(null);
  const {
    hasUnsavedChanges,
    isJsonModified,
    hasJsonErrors,
    isOnJsonTab,
    setHasUnsavedChanges,
    setHasJsonErrors,
    setIsOnJsonTab,
    setIsJsonModified,
  } = useSurveyDesigner();
  const designerRuntime = useDesignerRuntime();
  const { isReady: isExtensionsReady, onCreatorCreated } = useSurveyExtensions({
    extensionIdsToLoad: TEMPLATE_EXTENSION_IDS,
    runtimeDeps: {
      getRuntimeState: () => designerRuntime.stateRef.current,
    },
  });
  const { registerStorageHandlers, isStorageReady } = useStorageWithCreator({
    itemId: templateId,
    itemType: "template",
  });
  const router = useRouter();
  const [isEditingName, setIsEditingName] = useState(false);
  const [name, setName] = useState(templateName);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [originalName, setOriginalName] = useState(templateName);
  const { registerJsonEditor, prepareSave } = useJsonEditor({
    onEditsNotTracked: logJsonEditsNotTracked,
    onJsonStateChange: (state) => {
      setHasJsonErrors(state.hasErrors);
      setIsOnJsonTab(state.isOnJsonTab);
      setIsJsonModified(state.isJsonModified);
      if (state.isJsonModified) {
        setHasUnsavedChanges(true);
      }
    },
    downloadName: originalName,
  });
  const keepCreatorCleanup = useUnmountCleanup();
  const { bindMonacoTab, jsonTabLoading } = useMonacoJsonTab(creator, {
    onLoadFailed: logMonacoLoadFailure,
  });
  const [isSaving, setIsSaving] = useState(false);
  const [showSavedSuccess, setShowSavedSuccess] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [questionClasses, setQuestionClasses] = useState<any[]>([]);
  useRichTextEditing(creator);
  useCreatorJson(creator, templateJson);
  useTemplateDiagnostics(creator);
  useCreatorTabUrl(creator);
  const onQuestionsLoaded = useCallback((classes: any[]) => {
    setQuestionClasses(classes);
    setHasLoadFailed(false);
  }, []);
  const retryCustomQuestions = useRetryCustomQuestions({
    creator,
    onLoaded: onQuestionsLoaded,
  });

  const creatorTheme = useEndatixCreatorTheme();
  const creatorThemeRef = useRef(creatorTheme);
  creatorThemeRef.current = creatorTheme;

  useEffect(() => {
    if (creator === null) return;

    const setAsModified = (_: SurveyCreatorModel, options: ModifiedEvent) => {
      if (options.type === JSON_CHANGED_TYPE) return;

      setHasUnsavedChanges(true);
    };

    creator.onModified.add(setAsModified);

    return () => creator.onModified.remove(setAsModified);
  }, [creator, setHasUnsavedChanges]);

  const handleNameSave = useCallback(async () => {
    if (name === originalName) return;

    setIsSaving(true);

    try {
      const updateTemplateNameResult = await updateTemplateNameAction(
        templateId,
        name,
      ).catch(toActionFailure<string>("Failed to update template name"));

      if (!updateTemplateNameResult) {
        toast.error("Could not proceed with updating template name");
        return;
      }

      if (Result.isError(updateTemplateNameResult)) {
        toast.error(
          updateTemplateNameResult.message || "Failed to update template name",
        );
        setName(originalName);
        return;
      }

      setOriginalName(name);
      toast.success("Template name updated");
      setIsEditingName(false);
    } finally {
      setIsSaving(false);
    }
  }, [templateId, name, originalName]);

  useEffect(() => {
    customizeQuestionClassesOnCreator(creator, questionClasses);
  }, [creator, questionClasses]);

  useEffect(() => {
    const initializeNewCreator = async () => {
      if (creator || isCreatorInitializedRef.current) {
        return;
      }

      if (!isExtensionsReady) {
        return;
      }

      if (slkVal) {
        slk(slkVal);
      }

      // Before the await: a second run of this effect must not build a second Creator.
      isCreatorInitializedRef.current = true;
      const loadedClasses = await loadBuiltInCustomQuestionClasses();
      setHasLoadFailed(loadedClasses === null);
      const newQuestionClasses = loadedClasses ?? [];

      try {
        const newCreator = new SurveyCreator({
          ...(options || defaultCreatorOptions),
          showCreatorThemeSettings: false,
        });
        const unbindMonacoTab = bindMonacoTab(newCreator);

        applyEndatixCreatorTheme(
          newCreator,
          creatorThemeRef.current,
          document.getElementById("surveyCreatorContainer") ?? undefined,
        );
        setCreator(newCreator);
        onCreatorCreated(newCreator);

        const unregisterStorage = registerStorageHandlers(newCreator);
        const unregisterJsonEditor = registerJsonEditor(newCreator);

        if (newQuestionClasses.length > 0) {
          setQuestionClasses(newQuestionClasses);
        }

        keepCreatorCleanup(() => {
          unregisterJsonEditor();
          unbindMonacoTab();
          unregisterStorage();
        });
      } catch (error) {
        console.error("Error loading custom questions:", error);
      } finally {
        setIsLoading(false);
      }
    };

    void initializeNewCreator().catch((error: unknown) => {
      TelemetryLogger.error("Error loading custom questions", error);
      toast.error("Failed to load custom questions");
    });
  }, [
    options,
    slkVal,
    registerStorageHandlers,
    registerJsonEditor,
    bindMonacoTab,
    keepCreatorCleanup,
    creator,
    onCreatorCreated,
    isExtensionsReady,
  ]);

  useEffect(() => {
    if (!creator) {
      return;
    }

    // Delay re-apply until after theme class/token updates settle in the DOM.
    let frame1 = 0;
    let frame2 = 0;
    frame1 = globalThis.requestAnimationFrame(() => {
      frame2 = globalThis.requestAnimationFrame(() => {
        applyEndatixCreatorTheme(
          creator,
          creatorTheme,
          document.getElementById("surveyCreatorContainer") ?? undefined,
        );
      });
    });

    return () => {
      if (frame1) globalThis.cancelAnimationFrame(frame1);
      if (frame2) globalThis.cancelAnimationFrame(frame2);
    };
  }, [creator, creatorTheme]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target;
      if (
        inputRef.current &&
        target instanceof Node &&
        !inputRef.current.contains(target)
      ) {
        console.log("Clicked outside, waiting to save name...");
        setTimeout(() => {
          void handleNameSave();
        }, 0);
      }
    };

    if (isEditingName) {
      document.addEventListener("mousedown", handleClickOutside);
    } else {
      document.removeEventListener("mousedown", handleClickOutside);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isEditingName, handleNameSave]);

  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (hasUnsavedChanges) {
        e.preventDefault();
        e.returnValue = ""; // Required for Chrome
      }
    };

    globalThis.addEventListener("beforeunload", handleBeforeUnload);
    return () =>
      globalThis.removeEventListener("beforeunload", handleBeforeUnload);
  }, [hasUnsavedChanges]);

  const handleSaveAndGoBack = () => {
    if (hasUnsavedChanges || isJsonModified) {
      const confirm = globalThis.confirm(
        "There are unsaved changes. Are you sure you want to leave?",
      );
      if (confirm) {
        router.push("/forms/templates");
      }
    } else {
      router.push("/forms/templates");
    }
  };

  const saveTemplate = async () => {
    if (!hasUnsavedChanges && !isJsonModified) {
      toast.info("No changes to save");
      return;
    }

    const prepared = prepareSave(creator);
    if (Result.isError(prepared)) {
      toast.error(prepared.message);
      return;
    }

    setIsSaving(true);
    try {
      const result =
        (await updateTemplateJsonAction(templateId, prepared.value.payload)) ??
        Result.error("Could not proceed with updating template JSON");

      if (Result.isError(result)) {
        toast.error(result.message || "Failed to update template JSON");
        return;
      }

      if (prepared.value.acknowledge()) {
        setHasUnsavedChanges(false);
        setIsJsonModified(false);
      }
      setShowSavedSuccess(true);

      toast.success("Template saved");
    } finally {
      setIsSaving(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      void handleNameSave();
    } else if (e.key === "Escape") {
      setName(originalName);
      setIsEditingName(false);
    }
  };

  useEffect(() => {
    document.body.classList.add("overflow-hidden");
    return () => {
      document.body.classList.remove("overflow-hidden");
    };
  }, []);

  const saveDisabled = isSaving || hasJsonErrors;
  const showInvalidJson = isOnJsonTab && hasJsonErrors;
  const showUnsavedChanges = !hasJsonErrors && hasUnsavedChanges;
  const isCreatorLoading = isLoading || !isStorageReady || !isExtensionsReady;
  return (
    <>
      <div className="sticky top-0 z-50 mt-0 flex w-full items-center justify-between border-border/40 bg-background/95 px-6 pt-4 pb-4 backdrop-blur supports-[backdrop-filter]:bg-background/60">
        <div className="flex w-full items-center gap-8">
          <Button
            variant="ghost"
            size="icon-lg"
            aria-label="Save and Go Back"
            onClick={handleSaveAndGoBack}
            disabled={isSaving}
          >
            <ArrowLeftIcon />
          </Button>

          {isEditingName ? (
            <input
              ref={inputRef}
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={handleKeyDown}
              className="rounded border border-border text-lg font-bold"
              autoFocus
            />
          ) : (
            <button
              type="button"
              className="cursor-text px-1 text-lg font-bold hover:rounded hover:border hover:border-border"
              onClick={() => setIsEditingName(true)}
            >
              {name}
            </button>
          )}
        </div>
        <div className="flex items-center gap-2">
          <SurveyDesignStatusBadge
            isOnJsonTab={isOnJsonTab}
            isJsonModified={isJsonModified}
            hasJsonErrors={showInvalidJson}
            hasUnsavedChanges={showUnsavedChanges}
            isSaving={isSaving}
            showSavedSuccess={showSavedSuccess}
            onSavedSuccessDismiss={() => setShowSavedSuccess(false)}
          />
          <SurveyDesignSaveButton
            disabled={saveDisabled}
            onClick={saveTemplate}
            label="Save Template"
            savingLabel="Saving..."
            isPending={isSaving}
          />
        </div>
      </div>

      <div id="surveyCreatorContainer" className="relative">
        <CustomQuestionsNotice
          creator={creator}
          hasLoadFailed={hasLoadFailed}
          onRetry={retryCustomQuestions}
        />
        <JsonTabLoading {...jsonTabLoading} />
        {isCreatorLoading ? (
          <div className="flex h-[calc(100vh-80px)] items-center justify-center">
            <LoadingState label="Loading designer..." />
          </div>
        ) : creator ? (
          <CreatorImageStorage creator={creator} itemType="template" itemId={templateId}><SurveyCreatorComponent creator={creator} /></CreatorImageStorage>
        ) : (
          <div>Error loading form editor</div>
        )}
      </div>
    </>
  );
}

export default function FormTemplateEditor(
  props: Readonly<FormTemplateEditorProps>,
) {
  return (
    <DesignSurveyProvider>
      <FormTemplateEditorContent {...props} />
    </DesignSurveyProvider>
  );
}
