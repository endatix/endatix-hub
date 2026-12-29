"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import { useUnmountSignal } from "../publish-form/use-unmount-signal";
import type { FormAccessSource } from "./use-form-access";
import type { WhoCanOpen } from "./who-can-open";

/** Someone who may edit the form still has to say who can open it. */
export const isUndecided = ({ settingsHref, access }: WhoCanOpen) =>
  !!settingsHref &&
  access.isEnabled &&
  !access.isPublic &&
  !access.limitOnePerUser;

type Known = WhoCanOpen | null | undefined;

/** What the dialog shows of who can open the form, for as long as it is open. */
function useShownAccess(isShown: RefObject<boolean>) {
  const signal = useUnmountSignal();
  /** `null`: it could not be read. `undefined`: it is being read. */
  const [known, setKnown] = useState<Known>();
  /** What the author last saw, or was last told after closing; `null` when that was a doubt. */
  const seen = useRef<Known>(undefined);
  const isClosed = useCallback(
    () => signal().aborted || !isShown.current,
    [signal, isShown],
  );
  const show = useCallback(
    (next: (before: Known) => Known) => {
      if (isClosed()) return;
      seen.current = next(seen.current);
      setKnown(seen.current);
    },
    [isClosed],
  );
  return { known, seen, isClosed, show };
}

type AccessReadOptions = {
  isLive: boolean;
  /** Whether the dialog is open: a closing one keeps its content for a moment. */
  isShown: RefObject<boolean>;
  access: FormAccessSource;
};

/** Who can open the form, read once it is live. */
export function useAccessRead({ access, isLive, isShown }: AccessReadOptions) {
  const shown = useShownAccess(isShown);
  const { show } = shown;
  const [refusal, setRefusal] = useState<string>();
  /** The question has ended, and no later read opens it again. */
  const [isAnswered, setIsAnswered] = useState(false);
  const readAgain = useCallback(async () => {
    const now = await access.read();
    show((before) => now ?? before ?? null);
    setRefusal(access.refusal());
    if (now && !isUndecided(now)) setIsAnswered(true);
    return now;
  }, [access, show]);
  useEffect(() => {
    if (isLive) void readAgain();
  }, [isLive, readAgain]);
  /** Forgets what was read, which may be wrong, and reads it. */
  const readAnew = useCallback(async () => {
    show(() => undefined);
    await readAgain();
  }, [readAgain, show]);
  return { ...shown, refusal, readAgain, readAnew, isAnswered, setIsAnswered };
}

export type AccessReading = ReturnType<typeof useAccessRead>;
