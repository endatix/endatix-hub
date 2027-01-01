import type { Route } from "next";
import Link from "next/link";
import { useState, type ComponentProps } from "react";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { useIsPhone } from "@/lib/utils/hooks/use-media-query.hook";
import {
  DraftSaveStatus,
  saveActions,
  useUnsavedText,
  type SaveAction,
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

export function MenuAction({ label, run, href }: Readonly<SaveAction>) {
  return (
    <DropdownMenuItem
      className="min-h-11"
      asChild={href !== undefined}
      onSelect={run}
    >
      {href === undefined ? (
        label
      ) : (
        <Link href={href as Route} target="_blank">
          {label}
        </Link>
      )}
    </DropdownMenuItem>
  );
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
  // The draft and live times come with the status details' chunk; the actions must not wait for it,
  // since saving may fail because the connection is gone. Each opening of the menu tries again.
  const attempt = isPhone && menuTurns + 1;
  const State = useLazyModule(loadDetails, attempt)?.PhoneState;
  if (!isPhone) return undefined;

  // A viewer's draft has no controller, so nothing to act on.
  const actions = saveActions({ draft, commitText: draft.commitText });
  const items: SaveAction[] = [
    ...actions,
    {
      label: "Copy link",
      run: () => void copyFormLink(draft.owner.formId, access),
    },
  ];
  if (isThemeUnsaved && !theme.isSaving)
    items.push({ label: "Save theme", run: theme.save });
  return {
    // A copy is offered while a last save finishes, which is nothing to be told of.
    hasAlert: (!draft.finishing && actions.length > 0) || isThemeUnsaved,
    onOpenChange: () => setMenuTurns((turns) => turns + 1),
    items: (
      <>
        {State && (
          <State
            owner={draft.owner}
            head={draft.head}
            draftLine={
              canEdit ? (unsavedText ?? savedText(savedAt)) : undefined
            }
          />
        )}
        {items.map((action) => (
          <MenuAction key={action.label} {...action} />
        ))}
      </>
    ),
  };
}
