"use client";

import type { ShowText } from "../../edit-draft/text-keeper";
import { toast } from "@/components/ui/toast";
import { LoadingState } from "@/components/common/loading-state";
import { TelemetryLogger } from "@/features/telemetry";
import { customQuestions } from "@/customizations/questions/question-registry";
import {
  CreatorImageStorage,
  useStorageWithCreator,
} from "@/features/asset-storage/client";
import { useSurveyLicenseKey } from "@/features/config/survey-license-provider";
import { designerRuntimeDeps } from "./designer-runtime-deps";
import {
  DEFAULT_THEME_ID,
  ThemeDeleteDialog,
  ThemeSaveDialog,
  useThemeManagement,
} from "@/features/themes/manage-theme-editor";
import { useDesignerRuntime } from "@/lib/designer-runtime";
import type { DesignerAudience } from "@/lib/personalization/authoring";
import { registerAudioQuestionUI } from "@/lib/questions/audio-recorder";
import addRandomizeGroupFeature from "@/lib/questions/features/group-randomization";
import {
  initializeCustomQuestions,
  SpecializedSurveyQuestionType,
} from "@/lib/questions/infrastructure/specialized-survey-question";
import { questionLoaderModule } from "@/lib/questions/question-loader-module";
import { Result } from "@/lib/result";
import { useSurveyExtensions } from "@/lib/survey-extensions/ui/use-survey-extensions";
import { useAnyAnswered } from "@/lib/survey-features/any-answered";
import {
  ConvertInlineChoicesDialog,
  useConvertInlineChoicesUi,
} from "@/lib/survey-features/data-lists";
import { useSurveyDesigner } from "@/lib/survey-features/designer/design-survey.context";
import {
  applyFormDiagnosticsAudience,
  useFormDiagnostics,
} from "@/lib/survey-features/form-diagnostics";
import {
  getJsonModel,
  JsonEditorState,
  useJsonEditor,
} from "@/lib/survey-features/json-editor/use-json-editor.hook";
import { useQuestionLoops } from "@/lib/survey-features/question-loops";
import { useRichTextEditing } from "@/lib/survey-features/rich-text";
import {
  questionLinks,
  type QuestionLinks,
} from "@/lib/survey-features/survey-design/question-link";
import { useLoopAwareSummaryTableEditing } from "@/lib/survey-features/summary-table";
import {
  hidePreviewTab,
  useCreatorTabUrl,
  useLoadedSurvey,
  type LoadedSurvey,
} from "@/lib/survey-features/survey-design/ui";
import { applyEndatixCreatorTheme } from "@/lib/themes/creator-theme";
import { registerThemes } from "@/lib/themes/survey-theme";
import { useEndatixCreatorTheme } from "@/lib/themes/use-endatix-themes";
import { CreateCustomQuestionRequest } from "@/services/api";
import { useMonacoJsonTab } from "@/lib/survey-features/json-editor/use-monaco-json-tab.hook";
import { JsonTabLoading } from "@/lib/survey-features/json-editor/ui/json-tab-loading";
import { HUB_UPDATED, isHubUpdated } from "@/lib/utils/hub-updated";
import { useUnmountCleanup } from "@/lib/utils/hooks";
import {
  logJsonEditsNotTracked,
  logMonacoLoadFailure,
} from "./json-tab-telemetry";
import { useCallback, useEffect, useRef, useState } from "react";
import { useDesignerAudience } from "./use-designer-audience";
import type { Question } from "survey-core";
import { JsonObject, Serializer, slk, SvgRegistry } from "survey-core";
import "survey-core/i18n";
import "survey-core/survey-core.css";
import {
  getLocaleStrings,
  ICreatorOptions,
  SurveyInstanceCreatedEvent,
} from "survey-creator-core";
import "survey-creator-core/i18n";
import "survey-creator-core/survey-creator-core.css";
import { SurveyCreator, SurveyCreatorComponent } from "survey-creator-react";
import {
  CustomQuestionDialog,
  type CustomQuestionRequest,
} from "./custom-question-dialog";
import { createCustomQuestionAction } from "../../application/actions/create-custom-question.action";
import { useEditorAutosave, type EditorAutosave } from "./use-editor-autosave";
import { saveFormTheme } from "./save-form-theme";
import {
  customizeQuestionClassesOnCreator,
  loadBuiltInCustomQuestionClasses,
} from "./survey-creator-custom-questions";
import { CustomQuestionsNotice } from "./custom-questions-notice";
import { definitionSource } from "@/lib/survey-features/survey-design/definition-source";
import { recordCustomQuestionsLoad } from "@/lib/survey-features/survey-design/missing-question-types";

Serializer.addProperty("theme", {
  name: "id",
  type: "string",
  category: "general",
  visible: false,
});

Serializer.addProperty("survey", {
  name: "fileNamesPrefix",
  displayName: "File names prefix",
  type: "expression",
  category: "downloadSettings",
  categoryIndex: 901,
  visibleIndex: 1,
  isLocalizable: true,
});

registerAudioQuestionUI();
addRandomizeGroupFeature();

const translations = getLocaleStrings("en");

translations.pehelp.fileNamesPrefix =
  "Set a prefix for the downloaded submission files using an expression. <br/>" +
  "You can reference question values with curly braces, e.g. <em>{gender}</em> or <em>{age}</em>. Example: <br/>" +
  "<b>Example:</b> <input disabled name='example-expression' class='spg-comment spg-text p-1' value='{gender} + \"-\" + {age}'></input><br/>" +
  'creates file names like <em>"male-25-q1.pdf"</em> or <em>"female-30-profilePic-2.png"</em><br/>' +
  "This helps organize files by including specific answers provided by the respondent in the file name.<br/><br/>" +
  "<b>Note:</b> The expression is evaluated for each submission prior to donwloading the files provided by the respondent. The unique question's name, for which the file was uploaded is always added to the filename.<br/><br/>" +
  "For more information on how to write expression, see <a target='_blank' class='hover:underline' href='https://surveyjs.io/survey-creator/documentation/end-user-guide/expression-syntax'>Expression Syntax</a>.";

// Drawn as solid-fill paths (SurveyJS's own "icon-pg-*-24x24" property-grid
// tab icons are fill-based outlines, not strokes — a stroked path renders
// visibly bolder next to them at the same nominal width, especially at
// corners). Folder outline uses the hole trick (outer subpath + reversed
// inner subpath), with its 5 convex corners given a 1-unit radius fillet —
// the inner subpath's arcs use the opposite sweep flag from the outer's
// since it's traced in reverse for the fill-rule hole. The step where the
// tab meets the body is a concave corner and stays sharp. The arrow reuses
// the same solid stem+triangle shape as DRAG_CATEGORIZE_SVG.
const downloadSettingsIcon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M3 21A1 1 0 0 1 2 20L2 4A1 1 0 0 1 3 3L8 3A1 1 0 0 1 9 4L9 5L21 5A1 1 0 0 1 22 6L22 20A1 1 0 0 1 21 21ZM3.5 18.5A1 1 0 0 0 4.5 19.5L19.5 19.5A1 1 0 0 0 20.5 18.5L20.5 7.5A1 1 0 0 0 19.5 6.5L7.5 6.5L7.5 5.5A1 1 0 0 0 6.5 4.5L4.5 4.5A1 1 0 0 0 3.5 5.5Z"></path><path d="M13 9V12H15L12 16L9 12H11V9H13Z"></path></svg>`;
SvgRegistry.registerIcon("icon-download-settings", downloadSettingsIcon);
const questionLoopsIcon =
  '<svg id="Layer_1" xmlns="http://www.w3.org/2000/svg" version="1.1" viewBox="0 0 32 32"><defs><style>.st0{fill:none;stroke:#000;stroke-linecap:round;stroke-linejoin:round;stroke-width:2px}</style></defs><path class="st0" d="M3.3 18.3V28h25.4V9.7H9.6"/><path class="st0" d="M14.4 15.5 8.6 9.7 14.7 4"/></svg>';
SvgRegistry.registerIcon("icon-question-loops", questionLoopsIcon);

registerThemes();

/** What the designer asks about the JSON tab's text. */
export interface JsonTextHandle {
  /** Hands the JSON tab's text to the autosave; an error says why that text cannot be saved. */
  commitText: () => Result<void>;
  /** Opens the JSON tab with `text` as an unsaved edit; false when it cannot. */
  openText: ShowText;
}

/** What the designer's header and the assistant ask of the canvas. */
export interface FormEditorHandle extends JsonTextHandle {
  /** Saves a changed theme to the live form, and says how that went. */
  saveTheme: () => Promise<void>;
  /** The survey on screen, with the JSON tab's text; an error says why that text is not usable. */
  survey: () => Result<object> | undefined;
  /** The Creator once the draft is on the canvas; `null` until then. */
  getCreator: () => SurveyCreator | null;
  /** The links to the questions on the canvas now. */
  questionLinks: () => QuestionLinks;
}

interface FormEditorProps {
  formId: string;
  /** The survey to show, unless the autosave shows it; a new object replaces the canvas. */
  loaded: LoadedSurvey;
  formName: string;
  /** The survey can be looked at but not changed. */
  readOnly?: boolean;
  options?: ICreatorOptions;
  themeId?: string;
  isPublic?: boolean;
  formIsEnabled?: boolean;
  /** The form's participant properties for Preview as; absent with the flag off or no access. */
  audience?: DesignerAudience | null;
  initialPropertyGridVisible?: boolean;
  onThemeModificationChange?: (isModified: boolean) => void;
  /** Absent for someone who cannot edit: the canvas is then never saved. */
  autosave?: Partial<EditorAutosave>;
  /** The author must first choose which version of the draft to keep. */
  isPaused?: boolean;
  onEditorReady?: (editor: FormEditorHandle) => void;
  onPropertyGridControllerReady?: (
    controller: (visible: boolean) => void,
  ) => void;
}

/** The canvas lacks the questions that did not load, so nothing builds on a copy of it. */
function surveyOnCanvas(creator: SurveyCreator): Result<object> {
  return definitionSource(creator)?.missingTypes.length
    ? Result.error("This uses custom questions that are not loaded.")
    : getJsonModel(creator);
}

const defaultCreatorOptions: ICreatorOptions = {
  showPreview: true,
  showJSONEditorTab: true,
  showTranslationTab: true,
  showDesignerTab: true,
  showLogicTab: true,
  showThemeTab: true,
  showCreatorThemeSettings: false,
  themeForPreview: "Default",
};

function nameToTitle(name: string): string {
  const words = name
    .split(/[_\s-]+/)
    .flatMap((word) => word.split(/(?=[A-Z])/))
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase());
  return words.join(" ");
}

/** No theme is the default one. */
const isSameTheme = (a = DEFAULT_THEME_ID, b = DEFAULT_THEME_ID) => a === b;

const NOT_SAVED: Partial<EditorAutosave> = {};

/** The autosave may arrive after the Creator, and showing its draft closes the JSON tab: no tab opens before. */
function canShowDraft(
  { json }: LoadedSurvey,
  { connect }: Partial<EditorAutosave>,
) {
  return !!json || !!connect;
}

/** Loads every custom question of this build; one that fails is skipped. */
async function loadRegisteredQuestions() {
  for (const questionName of customQuestions) {
    try {
      await questionLoaderModule.loadQuestion(questionName);
      console.debug(`✅ Loaded custom question: ${questionName}`);
    } catch {
      console.warn(`⚠️ Failed to load custom question: ${questionName}`);
    }
  }
}

type CreatorCanvasProps = {
  creator: SurveyCreator | null;
  formId: string;
  isLoading: boolean;
};

function CreatorCanvas({
  creator,
  formId,
  isLoading,
}: Readonly<CreatorCanvasProps>) {
  if (isLoading)
    return (
      <div className="flex h-[calc(100vh-80px)] items-center justify-center">
        <LoadingState label="Loading designer..." />
      </div>
    );
  if (!creator) return <div>Error loading form editor</div>;

  return (
    <CreatorImageStorage creator={creator} itemType="form" itemId={formId}>
      <SurveyCreatorComponent creator={creator} />
    </CreatorImageStorage>
  );
}

function FormEditor({
  loaded,
  formId,
  formName,
  readOnly = false,
  options,
  themeId,
  audience,
  initialPropertyGridVisible = true,
  onThemeModificationChange,
  autosave = NOT_SAVED,
  isPaused = false,
  onEditorReady,
  onPropertyGridControllerReady,
}: Readonly<FormEditorProps>) {
  const slkVal = useSurveyLicenseKey();
  const designerRuntime = useDesignerRuntime();
  /** One load for every run of the build, so a later run cannot fail where an earlier one did not. */
  const questionTypes =
    useRef<ReturnType<typeof loadBuiltInCustomQuestionClasses>>(undefined);
  const [creator, setCreator] = useState<SurveyCreator | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [bindAudience, findParticipantDialog] = useDesignerAudience(
    formId,
    audience,
  );

  const { setHasJsonErrors, setIsOnJsonTab, setIsJsonModified } =
    useSurveyDesigner();

  const { registerStorageHandlers, isStorageReady } = useStorageWithCreator({
    itemId: formId,
    itemType: "form",
  });
  const onJsonStateChange = useCallback(
    (state: JsonEditorState) => {
      setHasJsonErrors(state.hasErrors);
      setIsOnJsonTab(state.isOnJsonTab);
      setIsJsonModified(state.isJsonModified);
    },
    [setHasJsonErrors, setIsOnJsonTab, setIsJsonModified],
  );
  const {
    registerJsonEditor,
    prepareSave,
    hasEditedText,
    editedText,
    openText,
    onTextEdit,
  } = useJsonEditor({
    onJsonStateChange,
    downloadName: formName,
    onEditsNotTracked: logJsonEditsNotTracked,
  });
  const { bindMonacoTab, jsonTabLoading } = useMonacoJsonTab(creator, {
    onLoadFailed: logMonacoLoadFailure,
    onCancel: () => autosave.keptText?.setAside(),
  });
  const { isReady: isExtensionsReady, onCreatorCreated } = useSurveyExtensions({
    runtimeDeps: designerRuntimeDeps(designerRuntime.stateRef),
  });

  const [questionClasses, setQuestionClasses] = useState<
    SpecializedSurveyQuestionType[] | null
  >([]);
  const { recordCanvas } = autosave;
  const markFormModified = useCallback(() => recordCanvas?.(), [recordCanvas]);
  useRichTextEditing(creator);
  useLoopAwareSummaryTableEditing(creator);
  const {
    initGlobals: initQuestionLoopsGlobals,
    bindToCreator: bindQuestionLoops,
  } = useQuestionLoops();
  const { initGlobals: initAnyAnsweredGlobals } = useAnyAnswered();

  const {
    initGlobals: initFormDiagnosticsGlobals,
    bindToCreator: bindFormDiagnostics,
  } = useFormDiagnostics(creator);

  const creatorTheme = useEndatixCreatorTheme();
  const creatorThemeRef = useRef(creatorTheme);
  creatorThemeRef.current = creatorTheme;

  const convertInlineChoicesUi = useConvertInlineChoicesUi({
    creator,
    markFormModified,
  });
  useLoadedSurvey(creator, loaded);
  const commitText = useEditorAutosave(creator, autosave, {
    prepareSave,
    hasEditedText,
    editedText,
    onTextEdit,
    isPaused,
    questionClasses,
  });
  // The Creator is built asynchronously, so its bindings' cleanup lands here and runs on unmount.
  // After the autosave's: it closes the JSON tab, whose last text the autosave still reads.
  const keepCreatorCleanup = useUnmountCleanup();

  const hasDraft = canShowDraft(loaded, autosave);
  useCreatorTabUrl(hasDraft ? creator : null, { isPreviewStep: true });

  const saveCustomQuestion = useCallback(
    async (element: Question, questionName: string, questionTitle: string) => {
      const json = new JsonObject().toJsonObject(element);

      const baseJsonData = {
        name: questionName,
        title: questionTitle,
        iconName: "icon-" + element.getType(),
        category: "custom",
        defaultQuestionTitle: questionTitle,
        inheritBaseProps: true,
      };

      const request: CreateCustomQuestionRequest = {
        name: questionName,
        description: questionTitle,
        jsonData: JSON.stringify({
          ...baseJsonData,
          ...(element.getType() === "panel"
            ? { elementsJSON: json.elements }
            : {
                questionJSON: {
                  ...json,
                  type: element.getType(),
                },
              }),
        }),
      };

      const result = await createCustomQuestionAction(request);
      if (result === undefined || Result.isError(result)) {
        toast.error(result?.message || "Failed to save custom question");
        return;
      }

      const savedQuestion = result.value;
      const parsedJson = JSON.parse(savedQuestion.jsonData);

      const questionClasses = initializeCustomQuestions([
        savedQuestion.jsonData,
      ]);
      if (questionClasses.length > 0) {
        creator?.toolbox.addItem({
          name: savedQuestion.name,
          title: parsedJson.title,
          iconName: parsedJson.iconName,
          json: {
            type: savedQuestion.name,
            name: savedQuestion.name,
          },
          category: parsedJson.category,
        });
      }

      toast.success("Custom question saved and added to toolbox");
    },
    [creator],
  );

  const [customQuestionRequest, setCustomQuestionRequest] =
    useState<CustomQuestionRequest | null>(null);
  const {
    saveThemeHandler,
    currentThemeId,
    isThemeDirty,
    themeSaveRequest,
    themeDeleteRequest,
    closeThemeDeleteRequest,
  } = useThemeManagement({
    formId,
    creator,
    themeId,
  });
  const isThemePicked = !isSameTheme(currentThemeId, themeId);
  const isThemeUnsaved = isThemeDirty || isThemePicked;

  // `saveThemeHandler` does nothing for a clean theme and resolves once the author has
  // answered its dialog; a theme it creates is the one assigned below.
  const saveTheme = useCallback(async () => {
    const edits = await saveThemeHandler();
    if (edits === "failed") return;
    const themed = await saveFormTheme({ formId, creator, themeId }).catch(
      (error): Result<string | undefined> =>
        Result.error(
          `${isHubUpdated(error) ? HUB_UPDATED : "Could not reach the server."} The theme is not live yet.`,
        ),
    );
    if (Result.isError(themed)) toast.error(themed.message);
    else if (themed.value)
      toast.success(`Theme set to ${themed.value}. It is live now.`);
    else if (edits === "saved") toast.success("Theme saved.");
  }, [saveThemeHandler, formId, creator, themeId]);

  useEffect(() => {
    onThemeModificationChange?.(isThemeUnsaved);
  }, [isThemeUnsaved, onThemeModificationChange]);

  useEffect(() => {
    onEditorReady?.({
      commitText,
      openText: (text, isWanted) =>
        !!creator && hasDraft && openText(creator, text, isWanted),
      saveTheme,
      survey: () => (creator ? surveyOnCanvas(creator) : undefined),
      // Not before the draft is on it: a tab chosen until then is kept in the address.
      getCreator: () => (hasDraft ? creator : null),
      questionLinks: () => (creator ? questionLinks(creator) : () => undefined),
    });
  }, [commitText, saveTheme, openText, creator, hasDraft, onEditorReady]);

  // Provide property grid controller to parent
  useEffect(() => {
    if (!creator) return;

    const propertyGridController = (visible: boolean) => {
      if (creator.showSidebar !== undefined) {
        creator.showSidebar = visible;
      }
    };

    onPropertyGridControllerReady?.(propertyGridController);
  }, [creator, onPropertyGridControllerReady]);

  const createCustomQuestionDialog = useCallback(
    (element: Question) => {
      const isDefaultName = /^(question|panel)\d+$/.test(element.name);
      setCustomQuestionRequest({
        elementName: element.name,
        defaultName: isDefaultName ? "" : element.name,
        defaultTitle: isDefaultName ? "" : nameToTitle(element.name),
        onSubmit: (name, title) => saveCustomQuestion(element, name, title),
      });
    },
    [saveCustomQuestion],
  );

  useEffect(() => {
    customizeQuestionClassesOnCreator(creator, questionClasses ?? []);
  }, [creator, questionClasses]);

  useEffect(() => {
    // The effect can run again while the question types load; only its latest run builds the Creator.
    // A second one would replace the editor the author already types in.
    let isStale = false;
    const initializeNewCreator = async () => {
      if (creator) {
        return;
      }

      if (!isExtensionsReady) {
        return;
      }

      if (slkVal) {
        slk(slkVal);
      }

      questionTypes.current ??= loadBuiltInCustomQuestionClasses();
      const loadedClasses = await questionTypes.current;
      // A failed load still opens the designer; it says so and can try again.
      setQuestionClasses(loadedClasses);

      try {
        await loadRegisteredQuestions();
        if (isStale) return;

        const creatorOptions = {
          ...(options || defaultCreatorOptions),
          showSidebar: initialPropertyGridVisible,
          showCreatorThemeSettings: false,
          readOnly,
        };
        initAnyAnsweredGlobals();
        initQuestionLoopsGlobals();
        initFormDiagnosticsGlobals();
        const newCreator = new SurveyCreator(creatorOptions);
        recordCustomQuestionsLoad(newCreator, loadedClasses);
        hidePreviewTab(newCreator);
        const unbindMonacoTab = bindMonacoTab(newCreator);
        applyEndatixCreatorTheme(
          newCreator,
          creatorThemeRef.current,
          document.getElementById("creator") ?? undefined,
        );
        const cleanupQuestionLoops = bindQuestionLoops(newCreator);
        const cleanupFormDiagnostics = bindFormDiagnostics(newCreator);
        const unbindAudience = bindAudience(newCreator);
        applyFormDiagnosticsAudience(newCreator, unbindAudience);

        setCreator(newCreator);

        onCreatorCreated(newCreator);

        const unregisterStorage = registerStorageHandlers(newCreator);
        const unregisterJsonEditor = registerJsonEditor(newCreator);

        newCreator.onSurveyInstanceCreated.add(
          (_, options: SurveyInstanceCreatedEvent) => {
            if (options.area === "property-grid") {
              const downloadSettingsCategory =
                options.survey.getPageByName("downloadSettings");
              if (downloadSettingsCategory) {
                (
                  downloadSettingsCategory as unknown as { iconName: string }
                ).iconName = "icon-download-settings";
                downloadSettingsCategory.title = "Download Settings";
              }
            }
            const questionLoopsCategory =
              options.survey.getPageByName("questionLoops");
            if (questionLoopsCategory) {
              (
                questionLoopsCategory as unknown as { iconName: string }
              ).iconName = "icon-question-loops";
              questionLoopsCategory.title = "Question Loops";
            }
          },
        );

        const unbindCreator = () => {
          cleanupQuestionLoops?.();
          applyFormDiagnosticsAudience(newCreator, undefined);
          cleanupFormDiagnostics?.();
          unbindAudience?.();
          unregisterJsonEditor();
          unbindMonacoTab();
          unregisterStorage();
        };
        keepCreatorCleanup(unbindCreator);
      } catch (error) {
        console.error("Error loading custom questions:", error);
      } finally {
        if (!isStale) setIsLoading(false);
      }
    };

    void initializeNewCreator().catch((error: unknown) => {
      if (isStale) return;
      TelemetryLogger.error("Error loading custom questions", error);
      toast.error("Failed to load custom questions");
    });
    return () => {
      isStale = true;
    };
  }, [
    formId,
    readOnly,
    options,
    slkVal,
    creator,
    initialPropertyGridVisible,
    bindAudience,
    registerStorageHandlers,
    registerJsonEditor,
    bindMonacoTab,
    keepCreatorCleanup,
    isExtensionsReady,
    onCreatorCreated,
    designerRuntime,
    bindQuestionLoops,
    bindFormDiagnostics,
    initAnyAnsweredGlobals,
    initFormDiagnosticsGlobals,
    initQuestionLoopsGlobals,
  ]);

  useEffect(() => {
    if (!creator) return;

    // Delay re-apply until after theme class/token updates settle in the DOM.
    let frame1 = 0;
    let frame2 = 0;
    frame1 = globalThis.window.requestAnimationFrame(() => {
      frame2 = globalThis.window.requestAnimationFrame(() => {
        applyEndatixCreatorTheme(
          creator,
          creatorTheme,
          document.getElementById("creator") ?? undefined,
        );
      });
    });

    return () => {
      if (frame1) globalThis.window.cancelAnimationFrame(frame1);
      if (frame2) globalThis.window.cancelAnimationFrame(frame2);
    };
  }, [creator, creatorTheme]);

  useEffect(() => {
    if (!creator) return;

    creator.onElementGetActions.add((_, options) => {
      const element = options.element as Question;
      if (element?.isQuestion || element?.isPanel) {
        options.actions.unshift({
          id: "create-custom-question",
          title: "Create Custom Question",
          iconName: "icon-toolbox",
          action: () => createCustomQuestionDialog(element),
        });
      }
    });

    return () => {
      creator.onElementGetActions.remove((_, options) => {
        const element = options.element as Question;
        if (element?.isQuestion || element?.isPanel) {
          options.actions = options.actions.filter(
            (action) => action.id !== "create-custom-question",
          );
        }
      });
    };
  }, [creator, createCustomQuestionDialog]);

  // An empty canvas would say the form is empty, and what the author does on it would be lost.
  const isCreatorLoading = isLoading || !isStorageReady || !hasDraft;

  return (
    <div id="creator" className="relative" inert={isPaused}>
      <CustomQuestionsNotice
        creator={creator}
        readOnly={readOnly}
        questionClasses={questionClasses}
        onLoaded={setQuestionClasses}
        reshow={autosave.reshow}
      />
      <JsonTabLoading {...jsonTabLoading} />
      <ConvertInlineChoicesDialog {...convertInlineChoicesUi.dialog} />
      <ThemeSaveDialog request={themeSaveRequest} />
      <ThemeDeleteDialog
        request={themeDeleteRequest}
        onClose={closeThemeDeleteRequest}
      />
      <CustomQuestionDialog
        request={customQuestionRequest}
        onClose={() => setCustomQuestionRequest(null)}
      />
      {findParticipantDialog}

      <CreatorCanvas
        creator={creator}
        formId={formId}
        isLoading={isCreatorLoading}
      />
    </div>
  );
}
export default FormEditor;
export type { DesignerAudience, FormEditorProps };
