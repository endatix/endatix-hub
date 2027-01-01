import { useState, type ComponentProps } from "react";
import { useIsPhone } from "@/lib/utils/hooks/use-media-query.hook";
import {
  DraftSaveStatus,
  saveActions,
  useUnsavedText,
} from "../../edit-draft/draft-save-status";
import type { OpenFormDraft } from "../../edit-draft/use-form-draft";
import {
  copyFormLink,
  type FormAccessKnown,
} from "../../share-form/copy-form-link";
import {
  loadDetails,
  savedText,
  StatusPopover,
  useSavedAt,
  type StatusFacts,
} from "../../view-status/status-popover";
import { useLazyModule } from "../use-lazy-module";

type Props = Pick<
  ComponentProps<typeof DraftSaveStatus>,
  "draft" | "commitText"
> & {
  canEdit: boolean;
  facts: StatusFacts;
};

/** The header's one status: what saving says, or for a viewer only what is published. */
export function DesignerSaveStatus({
  draft,
  commitText,
  canEdit,
  facts,
}: Readonly<Props>) {
  if (!canEdit) return <StatusPopover {...facts} />;
  return (
    <DraftSaveStatus
      draft={draft}
      commitText={commitText}
      frame={(text, tone) => <StatusPopover text={text} {...tone} {...facts} />}
    />
  );
}

type PhoneMenuArgs = {
  canEdit: boolean;
  draft: OpenFormDraft & {
    commitText: () => string | undefined;
    saveTheme: () => Promise<unknown>;
  };
  access: FormAccessKnown;
  isThemeUnsaved: boolean;
};

/** Offered once: not again while a save runs. */
function useThemeSave(saveTheme: () => Promise<unknown>) {
  const [isSaving, setIsSaving] = useState(false);
  const save = () => {
    setIsSaving(true);
    void saveTheme().finally(() => setIsSaving(false));
  };
  return { isSaving, save };
}

/** What a phone's header moves into its menu; `undefined` on a wider screen. */
export function usePhoneMenu({
  canEdit,
  draft,
  access,
  isThemeUnsaved,
}: PhoneMenuArgs) {
  const isPhone = useIsPhone();
  const savedAt = useSavedAt(draft.head);
  const unsavedText = useUnsavedText(draft);
  const [menuTurns, setMenuTurns] = useState(0);
  const theme = useThemeSave(draft.saveTheme);
  // The chunk the status details use, so it is here when the connection is lost. Should that fetch
  // fail, each opening of the menu tries again.
  const attempt = isPhone && menuTurns + 1;
  const Items = useLazyModule(loadDetails, attempt)?.PhoneMenuItems;
  if (!isPhone) return undefined;

  // A viewer's draft has no controller, so nothing to act on.
  const actions = saveActions({ draft, commitText: draft.commitText });
  return {
    // A copy is offered while a last save finishes, which is nothing to be told of.
    hasAlert: (!draft.finishing && actions.length > 0) || isThemeUnsaved,
    onOpenChange: () => setMenuTurns((turns) => turns + 1),
    items: Items && (
      <Items
        {...draft}
        draftLine={canEdit ? (unsavedText ?? savedText(savedAt)) : undefined}
        actions={actions}
        onCopyLink={() => void copyFormLink(draft.owner.formId, access)}
        onSaveTheme={isThemeUnsaved && !theme.isSaving ? theme.save : undefined}
      />
    ),
  };
}
