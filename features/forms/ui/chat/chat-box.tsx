"use client";

import { useBrand } from "@/lib/branding/client";
import {
  AlertCircle,
  ArrowUp,
  Mic,
  Paperclip,
  StopCircle,
  Globe,
  Repeat2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { toast } from "@/components/ui/toast";
import { Result } from "@/lib/result";
import { cn } from "@/lib/utils";
import {
  useEffect,
  useState,
  startTransition,
  useRef,
} from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  ConversationState,
  useFormAssistant,
} from "../../use-cases/design-form";

const ChatErrorAlert = ({
  errorMessage,
}: {
  errorMessage: string | undefined;
}) => {
  return (
    <Alert variant="destructive" className="">
      <AlertCircle className="h-4 w-4" />
      <AlertTitle>Error</AlertTitle>
      <AlertDescription>{errorMessage}</AlertDescription>
    </Alert>
  );
};

const SubmitButton = ({
  pending,
  disabled,
  retryMode = false,
}: {
  pending: boolean;
  disabled: boolean;
  retryMode?: boolean;
}) => {
  const chatIcon = retryMode ? (
    <Repeat2 className="size-4" />
  ) : pending ? (
    <StopCircle className="size-4" />
  ) : (
    <ArrowUp className="size-4" />
  );

  const tooltipText = retryMode ? "Retry" : "Send";

  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            type="submit"
            size="icon"
            className={cn("ml-auto", pending ? "cursor-progress" : "")}
            aria-disabled={pending}
            disabled={disabled || pending}
          >
            {chatIcon}
          </Button>
        </TooltipTrigger>
        <TooltipContent side="top">{tooltipText}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
};

interface ChatBoxProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Reads the survey the prompt is about, when it is sent; an error refuses to send. */
  readDefinition?: () => Result<string>;
  placeholder?: string;
  onFormGenerated?: () => void;
  /** Off for a box that appears without the user asking for it. */
  takesFocus?: boolean;
}

const ChatBox = ({
  className,
  placeholder,
  readDefinition,
  onFormGenerated,
  takesFocus = true,
  ...props
}: ChatBoxProps) => {
  const brand = useBrand();
  const [input, setInput] = useState("");
  const [retryMode, setRetryMode] = useState(false);
  const { chatContext, sendPrompt } = useFormAssistant();
  const [isTranslationMode, setIsTranslationMode] = useState(false);
  const [targetLanguage, setTargetLanguage] = useState("");
  const chatInputRef = useRef<HTMLTextAreaElement>(null);
  const languageInputRef = useRef<HTMLInputElement>(null);
  const mayTakeFocus = useRef(takesFocus);
  const isGeneratingResponse = chatContext?.isResponsePending ?? false;
  const hasFormCreated = !!chatContext?.formId;

  useEffect(() => {
    if (isTranslationMode) {
      // Only the user gets here, so the prompt may take the focus afterwards.
      mayTakeFocus.current = true;
      languageInputRef.current?.focus();
    } else if (mayTakeFocus.current) {
      chatInputRef.current?.focus();
    }
  }, [isTranslationMode]);

  /** Returns at once: React holds every navigation until a form action that is awaited ends. */
  const promptAction = (formData: FormData) => {
    void handleSendPrompt(formData);
  };

  const handleTranslateSubmit = () => {
    setRetryMode(false);
    if (!targetLanguage.trim()) {
      return;
    }
    const formData = new FormData();
    formData.set(
      "prompt",
      `Add ${targetLanguage} translations to this form...`,
    );

    if (chatContext) {
      formData.set("threadId", chatContext.threadId ?? "");
      formData.set("agentId", chatContext.agentId ?? "");
    }

    startTransition(() => {
      promptAction(formData);
    });

    setIsTranslationMode(false);
  };

  const handleSendPrompt = async (
    formData: FormData,
  ): Promise<ConversationState | undefined> => {
    const prompt = formData.get("prompt") as string;
    if (!prompt?.trim()) {
      return undefined;
    }

    const definition = readDefinition?.();
    if (definition && Result.isError(definition)) {
      toast.error(definition.message);
      // Also keeps a translation request, which has its own input.
      setInput(prompt);
      return undefined;
    }

    setRetryMode(false);

    const newChatContext = await sendPrompt(prompt, definition?.value);
    if (newChatContext.error) {
      setRetryMode(true);
      return newChatContext;
    }

    onFormGenerated?.();
    setInput("");
    return newChatContext;
  };

  const handleAddLanguages = () => {
    setIsTranslationMode(true);
    setTargetLanguage("");
  };

  const handleCancelTranslation = () => {
    setIsTranslationMode(false);
    setTargetLanguage("");
  };

  return (
    <div className={`flex flex-1 flex-col gap-2 ${className}`} {...props}>
      {chatContext?.error && (
        <ChatErrorAlert errorMessage={chatContext.error} />
      )}

      <div className="flex items-center justify-end gap-2">
        {hasFormCreated && isTranslationMode && (
          <Button
            variant="outline"
            size="sm"
            className="h-8 border-dashed"
            onClick={handleCancelTranslation}
            disabled={isGeneratingResponse}
          >
            Cancel translation
          </Button>
        )}
        {hasFormCreated && !isTranslationMode && (
          <Button
            disabled={isGeneratingResponse}
            variant="outline"
            size="sm"
            className="h-8 border-dashed"
            onClick={handleAddLanguages}
          >
            <Globe className="mr-2 h-4 w-4" />
            Add languages
          </Button>
        )}
      </div>

      {hasFormCreated && isTranslationMode && (
        <div className="flex items-center gap-2 rounded-lg border bg-muted/50 p-3">
          <span className="text-sm font-medium">Add new languages:</span>
          <input
            ref={languageInputRef}
            type="text"
            value={targetLanguage}
            onChange={(e) => setTargetLanguage(e.target.value)}
            placeholder="e.g., Spanish, French, German..."
            className="flex-1 rounded border px-2 py-1 text-sm focus:ring-1 focus:ring-ring focus:outline-none"
          />
          <Button
            disabled={isGeneratingResponse || !targetLanguage.trim()}
            variant="default"
            size="sm"
            onClick={handleTranslateSubmit}
            className="h-8"
          >
            <Globe className="mr-2 h-4 w-4" />
            {isGeneratingResponse ? "Translating..." : "Translate"}
          </Button>
        </div>
      )}

      <form
        action={promptAction}
        className="relative flex-1 overflow-hidden rounded-lg border bg-background focus-within:ring-1 focus-within:ring-ring"
      >
        <Label htmlFor="prompt" className="sr-only">
          Your prompt here
        </Label>
        <Textarea
          ref={chatInputRef}
          id="prompt"
          name="prompt"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              if (input.trim() && !isGeneratingResponse) {
                const form = e.currentTarget.form;
                if (form) {
                  form.requestSubmit();
                }
              }
            }
          }}
          placeholder={
            isTranslationMode && targetLanguage
              ? `Add ${targetLanguage} translations to this form...`
              : (placeholder ??
                "What would you like to achieve with your form?")
          }
          className="min-h-12 resize-none border-0 p-3 shadow-none focus:outline-none focus-visible:ring-0"
        />
        <div className="flex items-center p-3 pt-0">
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger asChild>
                <span className="inline-flex">
                  <Button
                    disabled
                    variant="ghost"
                    size="icon"
                    className="pointer-events-none disabled:opacity-50"
                  >
                    <Paperclip className="size-4" />
                    <span className="sr-only">Attach file</span>
                  </Button>
                </span>
              </TooltipTrigger>
              <TooltipContent side="top" className="z-[9999]">
                File attachments coming soon
              </TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger asChild>
                <span className="inline-flex">
                  <Button
                    disabled
                    variant="ghost"
                    size="icon"
                    className="pointer-events-none disabled:opacity-50"
                  >
                    <Mic className="size-4" />
                    <span className="sr-only">Use Microphone</span>
                  </Button>
                </span>
              </TooltipTrigger>
              <TooltipContent side="top" className="z-[9999]">
                Voice input coming soon
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
          <SubmitButton
            pending={isGeneratingResponse}
            disabled={input.length === 0}
            retryMode={retryMode}
          />
        </div>
      </form>
      <p className="text-center text-xs text-muted-foreground">
        {brand.personas.assistant} may make mistakes. Please use with
        discretion.
      </p>
    </div>
  );
};

export default ChatBox;
