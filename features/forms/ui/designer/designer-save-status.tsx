import type { ComponentProps } from "react";
import { DraftSaveStatus } from "../../edit-draft/draft-save-status";
import {
  StatusPopover,
  type StatusFacts,
} from "../../view-status/status-popover";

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
