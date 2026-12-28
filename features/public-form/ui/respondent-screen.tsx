"use client";

import {
  PublicStatusPage,
  publicStatusClassNames,
  type PublicStatusTone,
} from "@/components/public-status/public-status-page";
import type { LucideIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

/** What the action does, if there is one: something on this page, or another page to open. */
type RespondentAction =
  | { action: string; onAction: () => void; href?: never }
  | { action: string; href: string; onAction?: never }
  | { action?: never; onAction?: never; href?: never };

type RespondentScreenProps = RespondentAction & {
  icon: LucideIcon;
  tone: PublicStatusTone;
  heading: string;
  message: string[];
  isEmbed: boolean;
  /** The action runs: it can't be started again. */
  isPending?: boolean;
  /** The person is on this page now, so the host may bring the screen into view. */
  onSeen: () => void;
};

/** Takes the form's place with a message and at most one action, and tells a screen reader so. */
export function RespondentScreen({
  icon,
  tone,
  heading,
  message,
  action,
  onAction,
  href,
  isEmbed,
  isPending = false,
  onSeen,
}: Readonly<RespondentScreenProps>) {
  const { screenRef, takesFocus } = useScreenFocus(onSeen);
  return (
    <div
      ref={screenRef}
      // Announced once: by the focus, which reads the label, or else as an alert.
      {...(takesFocus
        ? { role: "group", "aria-label": [heading, ...message].join(" ") }
        : { role: "alert" })}
      tabIndex={-1}
      style={{ outline: "none" }}
    >
      <PublicStatusPage
        icon={icon}
        layout={isEmbed ? "embed" : "page"}
        message={message}
        title={heading}
        tone={tone}
      >
        {onAction && (
          <button
            className={publicStatusClassNames.action}
            disabled={isPending}
            onClick={onAction}
            type="button"
          >
            {action}
          </button>
        )}
        {href && (
          <a
            className={publicStatusClassNames.action}
            href={href}
            // Another page takes the whole window, never the embed's frame.
            target={isEmbed ? "_top" : undefined}
          >
            {action}
          </a>
        )}
      </PublicStatusPage>
    </div>
  );
}

/** Takes the focus only from this page: an embed's host page may be in use. */
function useScreenFocus(onSeen: () => void) {
  const screenRef = useRef<HTMLDivElement>(null);
  const onSeenRef = useRef(onSeen);
  const [takesFocus] = useState(() => document.hasFocus());
  useEffect(() => {
    if (!takesFocus) return;
    screenRef.current?.focus({ preventScroll: true });
    onSeenRef.current();
  }, [takesFocus]);
  return { screenRef, takesFocus };
}
