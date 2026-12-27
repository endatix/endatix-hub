"use client";

import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@/components/ui/resizable";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { ChevronLeft, ChevronRight, AlertCircle } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { PanelImperativeHandle } from "react-resizable-panels";
import ChatBox from "../chat/chat-box";
import { AssistantFolderSelect } from "@/features/forms/use-cases/design-form/ui/assistant-folder-select";
import ChatThread from "../chat/chat-thread";
import DotLoader from "@/components/loaders/dot-loader";
import FormEditorContainer from "./form-editor-container";
import type { Result } from "@/lib/result";
import type { LoadedSurvey } from "@/lib/survey-features/survey-design/ui";
import { ICreatorOptions } from "survey-creator-core";
import { useFormAssistant } from "../../use-cases/design-form/form-assistant.context";
import type {
  DesignerAudience,
  FormEditorHandle,
} from "./form-editor";
import type { EditorAutosave } from "./use-editor-autosave";

const CRITICAL_WIDTH = 600;

/**
 * Hands each new answer of the assistant to the canvas. The result a conversation already had when
 * the designer opened is skipped: the draft is what the author saved, and it can be newer.
 */
function useAssistantAnswer(onAnswer: (survey: object) => void) {
  const { chatContext } = useFormAssistant();
  const result = chatContext?.resultDefinition;
  const seen = useRef(result);
  useEffect(() => {
    if (!result || result === seen.current) return;
    seen.current = result;
    if (Object.keys(result).length > 0) onAnswer(result);
  }, [result, onAnswer]);
}

export interface FormEditorWithChatProps {
  formId: string;
  loaded: LoadedSurvey;
  formName: string;
  options?: ICreatorOptions;
  themeId?: string;
  isPublic?: boolean;
  formIsEnabled?: boolean;
  audience?: DesignerAudience | null;
  onThemeModificationChange?: (isModified: boolean) => void;
  autosave?: EditorAutosave;
  isPaused?: boolean;
  onEditorReady?: (editor: FormEditorHandle) => void;
  onAssistantAnswer: (survey: object) => void;
  /** The survey for the prompt, or why it cannot be sent now. */
  readDefinition: () => Result<string>;
}

type PanelProps = { isMobile: boolean; toggleCollapse: () => void };
type ConversationProps = {
  /** The survey the prompt is about, read when it is sent. */
  readDefinition: () => Result<string>;
  /** The panel is open for a moment before it first folds away; its prompt must not take the focus then. */
  isOpenedByAuthor: boolean;
};

function CollapsedAssistant({
  isMobile,
  toggleCollapse,
}: Readonly<PanelProps>) {
  return (
    <div className="flex w-full flex-col items-center gap-4">
      <TooltipProvider>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className={`${
                isMobile ? "hidden" : "flex"
              } -mt-2 items-center justify-center`}
              onClick={toggleCollapse}
            >
              <ChevronLeft className="h-10 w-10 stroke-[2.5]" />
            </Button>
          </TooltipTrigger>
          <TooltipContent className="border-black bg-black text-white">
            <p>Show AI Assistant</p>
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>
      <div className="flex flex-col items-center gap-2">
        <span
          className="text-lg font-semibold tracking-wide text-foreground/70"
          style={{
            writingMode: "vertical-rl",
            textOrientation: "mixed",
          }}
        >
          AI Assistant
        </span>
        <span
          className="rounded-full bg-primary px-1 py-2 text-xs font-medium tracking-wide text-primary-foreground"
          style={{ writingMode: "vertical-rl" }}
        >
          Beta
        </span>
      </div>
    </div>
  );
}

function Conversation({
  readDefinition,
  isOpenedByAuthor,
}: Readonly<ConversationProps>) {
  const { chatContext } = useFormAssistant();
  if (chatContext?.error)
    return (
      <Alert variant="destructive" className="mt-4">
        <AlertCircle className="h-4 w-4" />
        <AlertTitle>Unable to load conversation</AlertTitle>
        <AlertDescription>
          {chatContext.error}
          <br />
          <Button
            variant="outline"
            size="sm"
            className="mt-2"
            onClick={() => window.location.reload()}
          >
            Refresh page
          </Button>
        </AlertDescription>
      </Alert>
    );
  return (
    <>
      <ChatThread />
      <AssistantFolderSelect />
      {chatContext?.isResponsePending && (
        <DotLoader className="m-auto flex flex-none items-center" />
      )}
      <ChatBox
        readDefinition={readDefinition}
        takesFocus={isOpenedByAuthor}
        className="flex-end flex-none"
        placeholder="Ask for modifications to your form..."
      />
    </>
  );
}

function OpenAssistant({
  isMobile,
  toggleCollapse,
  ...conversation
}: Readonly<PanelProps & ConversationProps>) {
  return (
    <div className="-mt-2 flex w-full flex-col gap-4 p-2">
      <div className="flex w-full items-center justify-between px-2">
        <div className="flex items-center gap-2">
          <span className="text-lg font-semibold text-foreground/70">
            AI Assistant
          </span>
          <span className="rounded-full bg-primary px-2 py-0.5 text-xs font-medium text-primary-foreground">
            Beta
          </span>
        </div>
        <TooltipProvider>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className={`${isMobile ? "hidden" : "flex"}`}
                onClick={toggleCollapse}
              >
                <ChevronRight className="h-6 w-6 stroke-[2.5]" />
              </Button>
            </TooltipTrigger>
            <TooltipContent className="border-black bg-black text-white">
              <p>Hide AI Assistant</p>
            </TooltipContent>
          </Tooltip>
        </TooltipProvider>
      </div>
      <Conversation {...conversation} />
    </div>
  );
}

export default function FormEditorWithChat({
  formId,
  loaded,
  formName,
  options,
  themeId,
  isPublic,
  formIsEnabled,
  audience,
  onThemeModificationChange,
  autosave,
  isPaused,
  onEditorReady,
  onAssistantAnswer,
  readDefinition,
}: FormEditorWithChatProps) {
  const chatPanelRef = useRef<PanelImperativeHandle>(null);
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [isOpenedByAuthor, setIsOpenedByAuthor] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const propertyGridControllerRef = useRef<((visible: boolean) => void) | null>(
    null,
  );
  useAssistantAnswer(onAssistantAnswer);

  useEffect(() => {
    const checkWidth = () => {
      setIsMobile(window.innerWidth < CRITICAL_WIDTH);
      if (window.innerWidth < CRITICAL_WIDTH) {
        chatPanelRef.current?.collapse();
      }
    };

    checkWidth();
    window.addEventListener("resize", checkWidth);
    return () => window.removeEventListener("resize", checkWidth);
  }, []);

  const toggleCollapse = () => {
    const chatPanel = chatPanelRef.current;
    if (chatPanel?.isCollapsed()) {
      // Hide property grid immediately before expanding
      propertyGridControllerRef.current?.(false);
      chatPanel.expand();
    } else {
      // Show property grid immediately before collapsing
      propertyGridControllerRef.current?.(true);
      chatPanel?.collapse();
    }
  };

  const handleResize = (panelSize: { inPixels: number }) => {
    if (panelSize.inPixels > 300 && isCollapsed === false) {
      toggleCollapse();
      return;
    }
    // Not from the size: the browser rounds a collapsed 4% strip to 4.001% at some widths.
    setIsCollapsed(chatPanelRef.current?.isCollapsed() ?? false);
  };

  return (
    <div className="flex flex-1 overflow-hidden">
      <ResizablePanelGroup orientation="horizontal" className="flex-1">
        <ResizablePanel defaultSize="70%">
          <FormEditorContainer
            formId={formId}
            loaded={loaded}
            formName={formName}
            options={options}
            themeId={themeId}
            isPublic={isPublic}
            formIsEnabled={formIsEnabled}
            audience={audience}
            initialPropertyGridVisible={isCollapsed}
            onThemeModificationChange={onThemeModificationChange}
            autosave={autosave}
            isPaused={isPaused}
            onEditorReady={onEditorReady}
            onPropertyGridControllerReady={(controller) => {
              propertyGridControllerRef.current = controller;
            }}
          />
        </ResizablePanel>
        <ResizableHandle />
        <ResizablePanel
          panelRef={chatPanelRef}
          defaultSize="30%"
          minSize="30%"
          collapsible={true}
          collapsedSize="4%"
          onResize={(panelSize) => handleResize(panelSize)}
          className="transition-all duration-300 ease-in-out"
        >
          <div className="z-50 flex h-full shrink-0 border-l bg-background pt-6 md:px-4">
            {isCollapsed ? (
              <CollapsedAssistant
                isMobile={isMobile}
                toggleCollapse={() => {
                  setIsOpenedByAuthor(true);
                  toggleCollapse();
                }}
              />
            ) : (
              <OpenAssistant
                isMobile={isMobile}
                toggleCollapse={toggleCollapse}
                readDefinition={readDefinition}
                isOpenedByAuthor={isOpenedByAuthor}
              />
            )}
          </div>
        </ResizablePanel>
      </ResizablePanelGroup>
    </div>
  );
}
