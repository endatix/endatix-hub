"use client";

import { Spinner } from "@/components/loaders/spinner";
import { Button } from "@/components/ui/button";
import { DisabledButton } from "@/components/ui/disabled-button";

type PublishButtonProps = {
  /** Why publishing is not possible now. */
  blockedBy?: string;
  isPublishing: boolean;
  /** Respondents do not have the draft yet. */
  isUnpublished?: boolean;
  onClick: () => void;
};

export function PublishButton(props: Readonly<PublishButtonProps>) {
  if (!props.isPublishing) return <ReadyButton {...props} />;
  return (
    <Button onClick={props.onClick}>
      <Spinner size={16} />
      Publishing...
    </Button>
  );
}

function ReadyButton({
  blockedBy,
  isUnpublished,
  onClick,
}: Readonly<Omit<PublishButtonProps, "isPublishing">>) {
  const label = <>Publish{isUnpublished && <UnpublishedMark />}</>;
  if (blockedBy)
    return <DisabledButton tooltip={blockedBy}>{label}</DisabledButton>;
  const title = isUnpublished ? "Unpublished changes" : undefined;
  return (
    <Button title={title} onClick={onClick}>
      {label}
    </Button>
  );
}

/** Hidden from the button's name; the header's status says it in words. */
function UnpublishedMark() {
  return (
    <span
      aria-hidden="true"
      data-unpublished-mark=""
      className="size-2 rounded-full bg-warning ring-1 ring-primary-foreground"
    />
  );
}
