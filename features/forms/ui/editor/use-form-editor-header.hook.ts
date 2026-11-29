import { toast } from "@/components/ui/toast";
import { updateFormNameAction } from "@/features/forms/application/actions/update-form-name.action";
import { Result, toActionFailure } from "@/lib/result";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useTransition,
  RefObject,
} from "react";
import { useSurveyDesigner } from "@/lib/survey-features/designer/design-survey.context";
import { useEditorDraft } from "../../edit-draft/draft-editor-context";

interface UseFormEditorHeaderProps {
  formId: string;
  initialFormName: string;
  isCurrentThemeModified: boolean;
  onSave: () => Promise<void>;
  onNavigateBack: () => void;
}

export interface FormEditorHeaderState {
  // UI state
  isEditingName: boolean;
  name: string;
  inputRef: RefObject<HTMLInputElement | null>;
  isPending: boolean;
  isSaving: boolean;
  isJsonModified: boolean;
  hasUnsavedChanges: boolean;
  hasJsonErrors: boolean;
  isOnJsonTab: boolean;
  showSavedSuccess: boolean;

  // Handlers
  handleNameSave: () => void;
  handleSaveAndGoBack: () => void;
  handleKeyDown: (e: React.KeyboardEvent) => void;
  saveFormHandler: () => void;
  clearSavedSuccess: () => void;
  setIsEditingName: (editing: boolean) => void;
  setName: (name: string) => void;
}

function useSaveNameOnOutsideClick(editing: boolean, input: RefObject<HTMLInputElement | null>, save: () => void) {
  useEffect(() => {
    if (!editing) return;
    let timer: ReturnType<typeof setTimeout>;
    const outside = (event: MouseEvent) => {
      if (input.current && !input.current.contains(event.target as Node)) timer = setTimeout(save, 0);
    };
    document.addEventListener("mousedown", outside);
    return () => { clearTimeout(timer); document.removeEventListener("mousedown", outside); };
  }, [editing, input, save]);
}

export const useFormEditorHeader = ({
  formId,
  initialFormName,
  isCurrentThemeModified,
  onSave,
  onNavigateBack,
}: UseFormEditorHeaderProps): FormEditorHeaderState => {
  const { hasUnsavedChanges, hasJsonErrors, isOnJsonTab, isJsonModified } =
    useSurveyDesigner();
  const [isEditingName, setIsEditingName] = useState(
    initialFormName === "New Form",
  );
  const [name, setName] = useState(initialFormName);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [originalName, setOriginalName] = useState(initialFormName);
  const [isPending, startTransition] = useTransition();
  const [isSaving, setIsSaving] = useState(false);
  const [showSavedSuccess, setShowSavedSuccess] = useState(false);
  const controller = useEditorDraft()?.controller;
  const hasChanges = hasUnsavedChanges || isCurrentThemeModified || isJsonModified;

  const handleNameSave = useCallback(() => {
    if (controller?.editingPaused) return;
    if (name !== originalName) {
      startTransition(async () => {
        const updateNameResult = await updateFormNameAction(formId, name).catch(
          toActionFailure<string>("Something went wrong. Try again."),
        );
        if (updateNameResult === undefined) {
          toast.error("Could not proceed with updating form name");
          return;
        }

        if (Result.isError(updateNameResult)) {
          toast.error(
            "Failed to update form name: " + updateNameResult.message,
          );
          return;
        }

        setOriginalName(name);
        toast.success("Form name updated");
      });
    }
    setIsEditingName(false);
  }, [controller, formId, name, originalName, startTransition]);

  const handleSaveAndGoBack = useCallback(() => {
    if (!hasChanges) {
      onNavigateBack();
      return;
    }

    const confirm = window.confirm(
      "There are unsaved changes. Are you sure you want to leave?",
    );
    if (confirm) {
      onNavigateBack();
    }
  }, [
    hasChanges,
    onNavigateBack,
  ]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === "Enter") {
        handleNameSave();
      } else if (e.key === "Escape") {
        setName(originalName);
        setIsEditingName(false);
      }
    },
    [handleNameSave, originalName],
  );

  // Deliberately NOT wrapped in startTransition: the save flow can open a modal that
  // waits on the user, and a transition would both keep `isPending` stuck for as long
  // as the dialog is open and deprioritise the render that paints it.
  const saveFormHandler = useCallback(async () => {
    if (!hasChanges) {
      toast.info("Nothing to save");
      return;
    }

    setIsSaving(true);
    const signal = controller?.editSignal;
    try {
      await onSave();
      setShowSavedSuccess(!controller || !signal?.aborted && controller.isSaved);
    } catch (error) {
      console.error("Error in save flow:", error);
      toast.error("Failed to save changes");
    } finally {
      setIsSaving(false);
    }
  }, [controller, hasChanges, onSave]);

  const clearSavedSuccess = useCallback(() => setShowSavedSuccess(false), []);

  useSaveNameOnOutsideClick(isEditingName, inputRef, handleNameSave);

  return {
    isEditingName,
    name,
    inputRef,
    isPending,
    isSaving,
    hasUnsavedChanges,
    hasJsonErrors,
    isOnJsonTab,
    showSavedSuccess,
    isJsonModified,
    handleNameSave,
    handleSaveAndGoBack,
    handleKeyDown,
    saveFormHandler,
    clearSavedSuccess,
    setIsEditingName,
    setName,
  };
};
