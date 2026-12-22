"use client";

import { Spinner } from "@/components/loaders/spinner";
import { Button } from "@/components/ui/button";
import { DisabledButton } from "@/components/ui/disabled-button";

type PublishButtonProps = {
  /** Why publishing is not possible now. */
  blockedBy?: string;
  isPublishing: boolean;
  onClick: () => void;
};

export function PublishButton({
  blockedBy,
  isPublishing,
  onClick,
}: Readonly<PublishButtonProps>) {
  if (isPublishing) {
    return (
      <Button onClick={onClick}>
        <Spinner size={16} />
        Publishing...
      </Button>
    );
  }
  if (blockedBy)
    return <DisabledButton tooltip={blockedBy}>Publish</DisabledButton>;
  return <Button onClick={onClick}>Publish</Button>;
}
