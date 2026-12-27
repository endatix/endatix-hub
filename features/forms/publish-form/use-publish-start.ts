"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "@/components/ui/toast";

const LEFT_BEFORE_START =
  "You left before publishing started, so the form may not be live. Open it again to check.";

/** Known from the author's yes until the server answered the start. */
export function useStart(release: () => void) {
  const [isStarting, setIsStarting] = useState(false);
  const running = useRef<{ answered: Promise<void>; end: () => void }>(
    undefined,
  );
  const begin = useCallback(() => {
    let end = () => {};
    const answered = new Promise<void>((resolve) => (end = resolve));
    running.current = { answered, end };
    setIsStarting(true);
  }, []);
  const end = useCallback(() => {
    running.current?.end();
    running.current = undefined;
    setIsStarting(false);
    release();
  }, [release]);
  /** Also before React renders it. */
  const isUnanswered = useCallback(() => running.current !== undefined, []);
  useEffect(
    () => () => {
      // Nothing sends the start again once the designer is gone.
      if (isUnanswered()) toast.error(LEFT_BEFORE_START);
    },
    [isUnanswered],
  );
  const whenAnswered = useCallback(async () => running.current?.answered, []);
  return { isStarting, begin, end, isUnanswered, whenAnswered };
}
