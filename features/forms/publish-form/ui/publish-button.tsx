"use client";

import type { ReactNode } from "react";
import { Spinner } from "@/components/loaders/spinner";
import { Button } from "@/components/ui/button";
import { DisabledButton } from "@/components/ui/disabled-button";
import { toast } from "@/components/ui/toast";
import { useIsPhone } from "@/lib/utils/hooks/use-media-query.hook";

type PublishButtonProps = {
  /** Why publishing is not possible now. */
  blockedBy?: string;
  isPublishing: boolean;
  /** Respondents do not have the draft yet. */
  isUnpublished?: boolean;
  onClick: () => void;
};

/** One width on a phone, whatever the button says. */
const PHONE_SIZE = "max-md:relative max-md:h-11 max-md:w-20";

export function PublishButton(props: Readonly<PublishButtonProps>) {
  if (!props.isPublishing) return <ReadyButton {...props} />;
  return (
    <Button className={PHONE_SIZE} onClick={props.onClick}>
      <Spinner size={16} />
      <span className="max-md:sr-only">Publishing...</span>
    </Button>
  );
}

function ReadyButton({
  blockedBy,
  isUnpublished,
  onClick,
}: Readonly<Omit<PublishButtonProps, "isPublishing">>) {
  const isPhone = useIsPhone();
  const label = <>Publish{isUnpublished && <UnpublishedMark />}</>;
  if (blockedBy && isPhone)
    return <TapToSayWhy reason={blockedBy}>{label}</TapToSayWhy>;
  if (blockedBy)
    return <DisabledButton tooltip={blockedBy}>{label}</DisabledButton>;
  const title = isUnpublished ? "Unpublished changes" : undefined;
  return (
    <Button className={PHONE_SIZE} title={title} onClick={onClick}>
      {label}
    </Button>
  );
}

/** A blocked Publish on a phone, which has no hover to say why. */
function TapToSayWhy({
  reason,
  children,
}: Readonly<{ reason: string; children: ReactNode }>) {
  return (
    <Button
      aria-disabled
      className={`bg-primary/50 ${PHONE_SIZE}`}
      onClick={() => toast.info(reason)}
    >
      {children}
    </Button>
  );
}

/** Hidden from the button's name; the header's status says it in words. */
function UnpublishedMark() {
  return (
    <span
      aria-hidden="true"
      data-unpublished-mark=""
      className="size-2 rounded-full bg-warning ring-1 ring-primary-foreground max-md:absolute max-md:top-1.5 max-md:right-1.5"
    />
  );
}
