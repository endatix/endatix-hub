"use client";

import { useState, useSyncExternalStore, type RefObject } from "react";
import {
  CloudOff,
  Monitor,
  Smartphone,
  Tablet,
  X,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatRelativeOrCompactDateTime } from "@/lib/date-utils";
import { cn } from "@/lib/utils";
import { useReturnFocus } from "./use-return-focus.hook";
import {
  previewSrc,
  type PreviewSummary,
  type PreviewVersion,
} from "../preview-version";

const DEVICES = [
  { id: "desktop", label: "Desktop", width: "100%", Icon: Monitor },
  { id: "tablet", label: "Tablet", width: "768px", Icon: Tablet },
  { id: "phone", label: "Phone", width: "390px", Icon: Smartphone },
] as const;

type DeviceId = (typeof DEVICES)[number]["id"];

const NOT_SAVED = "Answers here are not saved.";

const versionName = ({ activeNumber }: PreviewSummary) =>
  activeNumber ? `v${activeNumber}` : "the live version";

function liveNotice(summary: PreviewSummary): string {
  const published = summary.publishedAt
    ? `, published ${formatRelativeOrCompactDateTime(summary.publishedAt, new Date())}`
    : "";
  const what = `${versionName(summary)}${published}`;
  return summary.isEnabled
    ? `This is what respondents see: ${what}. ${NOT_SAVED}`
    : `The form is closed. It would show ${what}. ${NOT_SAVED}`;
}

function draftNotice(summary: PreviewSummary): string {
  if (summary.neverPublished)
    return `Draft. Nobody can open this form until you publish it. ${NOT_SAVED}`;
  const respondents = summary.isEnabled
    ? `Respondents still get ${versionName(summary)}.`
    : "The form is closed.";
  return `Draft, not live yet. ${respondents} ${NOT_SAVED}`;
}

const subscribeToConnection = (onChange: () => void) => {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
};

const useIsOnline = () =>
  useSyncExternalStore(
    subscribeToConnection,
    () => navigator.onLine,
    () => true,
  );

/** The versions worth telling apart: none to switch between unless the draft differs. */
function useShownVersion({ neverPublished, waitingEdits }: PreviewSummary) {
  const [picked, setPicked] = useState<PreviewVersion>("draft");
  if (neverPublished) return { shown: "draft" as const, setPicked };
  if (!waitingEdits) return { shown: "live" as const, setPicked };
  return { shown: picked, setPicked };
}

type Option<T extends string> = {
  id: T;
  label: string;
  Icon?: LucideIcon;
};

type SegmentedProps<T extends string> = {
  label: string;
  options: readonly Option<T>[];
  value: T;
  onPick: (id: T) => void;
  className?: string;
};

type SegmentProps<T extends string> = {
  option: Option<T>;
  selected: boolean;
  onPick: (id: T) => void;
};

function Segment<T extends string>(props: Readonly<SegmentProps<T>>) {
  const { option, selected, onPick } = props;
  const { id, label, Icon } = option;
  return (
    <Button
      size={Icon ? "icon" : "sm"}
      variant="ghost"
      className={cn("h-8", selected && "bg-background shadow-sm")}
      aria-label={Icon ? label : undefined}
      aria-pressed={selected}
      title={Icon ? label : undefined}
      onClick={() => onPick(id)}
    >
      {Icon ? <Icon /> : label}
    </Button>
  );
}

function Segmented<T extends string>(props: Readonly<SegmentedProps<T>>) {
  const { label, options, value, onPick, className } = props;
  return (
    <div
      role="group"
      aria-label={label}
      className={cn("flex gap-1 rounded-lg bg-muted p-1", className)}
    >
      {options.map((option) => (
        <Segment
          key={option.id}
          option={option}
          selected={value === option.id}
          onPick={onPick}
        />
      ))}
    </div>
  );
}

type VersionSwitchProps = {
  summary: PreviewSummary;
  shown: PreviewVersion;
  onPick: (version: PreviewVersion) => void;
};

const liveName = ({ activeNumber }: PreviewSummary) =>
  activeNumber ? `Live v${activeNumber}` : "Live";

const versionOptions = (summary: PreviewSummary) =>
  [
    { id: "draft", label: "Draft" },
    { id: "live", label: liveName(summary) },
  ] as const;

/** A switch when the draft and the live version differ, else the name of the one shown. */
function VersionSwitch(props: Readonly<VersionSwitchProps>) {
  const { summary, shown, onPick } = props;
  if (!summary.waitingEdits)
    return (
      <span className="rounded-md border px-2 py-0.5 text-xs font-medium">
        {shown === "draft" ? "Draft" : liveName(summary)}
      </span>
    );
  return (
    <Segmented
      label="Version"
      options={versionOptions(summary)}
      value={shown}
      onPick={onPick}
    />
  );
}

type DeviceSwitchProps = {
  device: DeviceId;
  onPick: (device: DeviceId) => void;
};

type FrameProps = {
  formId: string;
  shown: PreviewVersion;
  device: DeviceId;
};

function Offline() {
  return (
    <div
      role="status"
      className="flex flex-1 flex-col items-center justify-center gap-2 px-6 text-center"
    >
      <CloudOff className="text-muted-foreground" />
      <p className="font-medium">Preview needs a connection</p>
      <p className="text-sm text-muted-foreground">
        The form comes back, with what you typed, when you are online again.
      </p>
    </div>
  );
}

function PreviewIframe({ formId, shown, device }: Readonly<FrameProps>) {
  return (
    <iframe
      src={previewSrc(formId, shown)}
      title={`${shown} form`}
      className="ph-no-capture h-full max-w-full border-0 bg-background"
      style={{ width: DEVICES.find(({ id }) => id === device)?.width }}
    />
  );
}

/** Stays mounted while offline, hidden, so what was typed survives a lost connection. */
function PreviewFrame(props: Readonly<FrameProps>) {
  const online = useIsOnline();
  // A frame that starts loading with no connection stays blank, so it waits for one.
  const [connected, setConnected] = useState(online);
  if (online && !connected) setConnected(true);
  return (
    <>
      {online ? null : <Offline />}
      <div
        hidden={!online}
        className={cn(
          "min-h-0 flex-1 justify-center bg-muted",
          online && "flex",
        )}
      >
        {connected ? <PreviewIframe {...props} /> : null}
      </div>
    </>
  );
}

const NOTICE_TONES = {
  draft: "bg-amber-50 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  live: "bg-emerald-50 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200",
};

function Notice({
  summary,
  shown,
}: Readonly<{ summary: PreviewSummary; shown: PreviewVersion }>) {
  const text = shown === "draft" ? draftNotice(summary) : liveNotice(summary);
  return (
    <p className={cn("border-b px-3 py-2 text-sm", NOTICE_TONES[shown])}>
      {text}
    </p>
  );
}

function HeaderActions({ device, onPick }: Readonly<DeviceSwitchProps>) {
  return (
    <div className="ml-auto flex items-center gap-2">
      {/* Hidden on phones, where the dialog is already a phone's width. */}
      <Segmented
        label="Width"
        options={DEVICES}
        value={device}
        onPick={onPick}
        className="hidden md:flex"
      />
      <DialogClose asChild>
        <Button size="icon" variant="outline" aria-label="Close">
          <X />
        </Button>
      </DialogClose>
    </div>
  );
}

function PreviewBody({
  formId,
  summary,
}: Readonly<{ formId: string; summary: PreviewSummary }>) {
  const { shown, setPicked } = useShownVersion(summary);
  const [device, setDevice] = useState<DeviceId>("desktop");
  return (
    <>
      <header className="flex items-center gap-3 border-b px-3 py-2">
        <DialogTitle className="max-md:sr-only">Preview</DialogTitle>
        <VersionSwitch summary={summary} shown={shown} onPick={setPicked} />
        <HeaderActions device={device} onPick={setDevice} />
      </header>
      <Notice summary={summary} shown={shown} />
      <PreviewFrame key={shown} formId={formId} shown={shown} device={device} />
    </>
  );
}

type FormPreviewDialogProps = {
  formId: string;
  summary: PreviewSummary;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Gets the keyboard back when what opened the dialog is gone, such as a menu item. */
  menuButtonRef?: RefObject<HTMLButtonElement | null>;
};

/** The form as respondents see it, over the page: the draft, or the live version beside it. */
export function FormPreviewDialog(props: Readonly<FormPreviewDialogProps>) {
  const { formId, summary, open, onOpenChange, menuButtonRef } = props;
  const { rememberOpener, onCloseAutoFocus } = useReturnFocus(menuButtonRef);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        aria-describedby={undefined}
        onOpenAutoFocus={rememberOpener}
        onCloseAutoFocus={onCloseAutoFocus}
        showCloseButton={false}
        className="flex h-dvh w-screen max-w-none flex-col gap-0 overflow-hidden rounded-none p-0 sm:max-w-none md:h-[calc(100dvh-3rem)] md:w-[calc(100vw-3rem)] md:rounded-lg"
      >
        <PreviewBody formId={formId} summary={summary} />
      </DialogContent>
    </Dialog>
  );
}
