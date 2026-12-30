"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { DesignerRuntimeAccess } from "@/lib/designer-runtime";
import type { DraftEditor } from "../edit-draft/draft-editor";
import FormDesignerWrapper, {
  type FormDesignerWrapperProps,
} from "../ui/designer/form-designer-wrapper";
import { EditingNotice } from "./editing-notice";
import { useSharedDraft } from "./use-shared-draft";

type SharedDesignerProps = Omit<FormDesignerWrapperProps, "publishingRef"> & {
  editor: DraftEditor;
};

/** The form designer, opened read-only while someone else is editing the form, until the author takes over. */
export function SharedDesigner({
  editor,
  ...designer
}: Readonly<SharedDesignerProps>) {
  const { formId, scope, draft, myUserId, canEdit, mayKeepCopies } = designer;
  const root = useRef<HTMLElement>(null);
  const publishingRef = useRef<boolean>(null);
  // Kept here: the designer is replaced when it opens for editing, and the page does not read the form again.
  const [chosenPublic, setChosenPublic] = useState<boolean>();
  const { opened, other, isTakingOver, takeOver } = useSharedDraft({
    formId,
    scope,
    draft,
    editor,
    myUserId,
    canEdit,
    mayKeepCopies,
    publishingRef,
  });

  // A colleague can have published since the page was read, which only the newer draft shows.
  const awaitsFirstPublish =
    designer.awaitsFirstPublish &&
    opened.draft.activeNumber === draft.activeNumber;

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
      className="flex h-full flex-col outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
    >
      <EditingNotice
        name={other}
        isWatching={opened.isWatching}
        hasOpened={opened.id > 0}
        isTakingOver={isTakingOver}
        onTakeOver={() => void takeOver()}
      />
      <div className="min-h-0 flex-1">
        <DesignerRuntimeAccess isReadOnly={opened.isWatching}>
          <FormDesignerWrapper
            {...designer}
            key={opened.id}
            isPublic={chosenPublic ?? designer.isPublic}
            onAccess={setChosenPublic}
            draft={opened.draft}
            awaitsFirstPublish={awaitsFirstPublish}
            canEdit={canEdit && !opened.isWatching}
            publishingRef={publishingRef}
          />
        </DesignerRuntimeAccess>
      </div>
    </section>
  );
}
