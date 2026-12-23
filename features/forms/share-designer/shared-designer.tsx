"use client";

import { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { useFormAssistant } from "@/features/forms/use-cases/design-form/form-assistant.context";
import FormDesignerWrapper, {
  type FormDesignerWrapperProps,
} from "../ui/designer/form-designer-wrapper";
import type { DraftEditor } from "../edit-draft/draft-editor";
import { EditingNotice } from "./editing-notice";
import { useSharedDraft } from "./use-shared-draft";

const TEXT_FIELD = "input, textarea, [contenteditable='true']";
const OPEN_DIALOG = "[role='dialog'], [role='alertdialog']";

type SharedDesignerProps = Omit<FormDesignerWrapperProps, "hasWork"> & {
  editor: DraftEditor;
};

/** The form designer, read-only while someone else is editing the form, until the author takes over. */
export function SharedDesigner({
  editor,
  ...designer
}: Readonly<SharedDesignerProps>) {
  const { formId, scope, draft, myUserId, canEdit } = designer;
  const { chatContext } = useFormAssistant();
  const isAnswering = useRef(false);
  useEffect(() => {
    isAnswering.current = !!chatContext?.isResponsePending;
  });
  const root = useRef<HTMLElement>(null);
  const hasWork = useRef<() => boolean>(null);
  const isBusy = useCallback(() => {
    const field = document.activeElement;
    // A text can be typed and not yet known to anything but its field.
    const isTyping =
      !!field?.matches(TEXT_FIELD) && !!root.current?.contains(field);
    const isAsking = !!document.querySelector(OPEN_DIALOG);
    return isTyping || isAsking || isAnswering.current || !!hasWork.current?.();
  }, []);
  const { opened, other, isTakingOver, takeOver } = useSharedDraft({
    formId,
    scope,
    draft,
    editor,
    myUserId,
    canEdit,
    isBusy,
  });

  // The designer that had the focus is gone, and so is the Take over button.
  useLayoutEffect(() => {
    if (opened.id > 0 && document.activeElement === document.body)
      root.current?.focus();
  }, [opened.id]);

  return (
    <section
      ref={root}
      tabIndex={-1}
      aria-label="Form designer"
      className="flex h-full flex-col outline-none"
    >
      <EditingNotice
        name={other}
        isWatching={opened.isWatching}
        isTakingOver={isTakingOver}
        onTakeOver={() => void takeOver()}
      />
      <div className="min-h-0 flex-1">
        <FormDesignerWrapper
          {...designer}
          key={opened.id}
          draft={opened.draft}
          canEdit={canEdit && !opened.isWatching}
          hasWork={hasWork}
        />
      </div>
    </section>
  );
}
