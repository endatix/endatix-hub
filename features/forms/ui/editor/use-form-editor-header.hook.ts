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

interface UseFormEditorHeaderProps {
  formId: string;
  initialFormName: string;
  canEdit: boolean;
}

export interface FormEditorHeaderState {
  // UI state
  isEditingName: boolean;
  name: string;
  inputRef: RefObject<HTMLInputElement | null>;
  isPending: boolean;

  // Handlers
  handleNameSave: () => void;
  handleKeyDown: (e: React.KeyboardEvent) => void;
  setIsEditingName: (editing: boolean) => void;
  setName: (name: string) => void;
}

export const useFormEditorHeader = ({
  formId,
  initialFormName,
  canEdit,
}: UseFormEditorHeaderProps): FormEditorHeaderState => {
  const [isEditingName, setIsEditingName] = useState(
    canEdit && initialFormName === "New Form",
  );
  const [name, setName] = useState(initialFormName);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [originalName, setOriginalName] = useState(initialFormName);
  const [isPending, startTransition] = useTransition();

  const handleNameSave = useCallback(() => {
    // A newer name typed while this one was saving stays.
    const restoreName = () =>
      setName((current) => (current === name ? originalName : current));
    if (name !== originalName) {
      startTransition(async () => {
        const updateNameResult = await updateFormNameAction(formId, name).catch(
          toActionFailure<string>("Something went wrong. Try again."),
        );
        if (updateNameResult === undefined) {
          restoreName();
          toast.error("Could not proceed with updating form name");
          return;
        }

        if (Result.isError(updateNameResult)) {
          restoreName();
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
  }, [formId, name, originalName, startTransition]);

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

  // Handle click outside to save name
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (inputRef.current && !inputRef.current.contains(e.target as Node)) {
        setTimeout(() => {
          handleNameSave();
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

  return {
    isEditingName,
    name,
    inputRef,
    isPending,
    handleNameSave,
    handleKeyDown,
    setIsEditingName,
    setName,
  };
};
