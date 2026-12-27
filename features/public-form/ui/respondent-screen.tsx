"use client";

import {
  PublicStatusPage,
  publicStatusClassNames,
  type PublicStatusTone,
} from "@/components/public-status/public-status-page";
import type { LucideIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

type RespondentScreenProps = {
  icon: LucideIcon;
  tone: PublicStatusTone;
  heading: string;
  message: string[];
  /** What the button says. */
  action: string;
  onAction: () => void;
  isEmbed: boolean;
  /** The person is on this page now, so the host may bring the screen into view. */
  onSeen: () => void;
};

/** Takes the form's place with a message and one action, and tells a screen reader so. */
export function RespondentScreen({
  icon,
  tone,
  heading,
  message,
  action,
  onAction,
  isEmbed,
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
        <button
          className={publicStatusClassNames.action}
          onClick={onAction}
          type="button"
        >
          {action}
        </button>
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
