"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import type { Offered, ShowText, TextKeeper } from "./text-keeper";
import { whenEdited } from "./when-edited";

const PROBLEMS: Record<Offered["reason"], string> = {
  error: "has an error",
  number: "has a number that is too long",
};
const NOT_READ =
  "Your unsaved JSON could not be read from this device. Try again.";
const NOT_SHOWN =
  "The JSON tab could not show it. Save or undo what is there first.";

function useIsMoved(keeper: TextKeeper, kept: Offered | undefined) {
  const [moved, setMoved] = useState<Offered>();
  useEffect(() => {
    if (!kept) return;
    void keeper.isMoved(kept).then((is) => setMoved(is ? kept : undefined));
  }, [keeper, kept]);
  return !!kept && moved === kept;
}

type KeptTextNoticeProps = {
  keeper: TextKeeper;
  /** Puts the text in the JSON tab; `false` when it does not take it. */
  openText: ShowText;
};

function useOpening({ keeper, openText }: KeptTextNoticeProps) {
  const [isOpening, setIsOpening] = useState(false);

  const open = async (text: Offered) => {
    setIsOpening(true);
    try {
      const isShown = await keeper.open(text, openText);
      // Still offered: the JSON tab did not take it. Gone: another tab has it.
      if (!isShown && keeper.offered().includes(text)) toast.error(NOT_SHOWN);
    } catch {
      toast.error(NOT_READ);
    } finally {
      setIsOpening(false);
    }
  };

  return { isOpening, open };
}

function useKeptOffer(props: KeptTextNoticeProps) {
  const { keeper } = props;
  const { isOpening, open } = useOpening(props);
  const kept = useSyncExternalStore(
    keeper.subscribe,
    keeper.offer,
    keeper.offer,
  );
  const isMoved = useIsMoved(keeper, kept);
  const discard = (text: Offered) => keeper.discard(text);

  return { kept, isMoved, isOpening, open, discard };
}

/** JSON that an earlier visit could not save. It opens only when the author asks. */
export function KeptTextNotice(props: Readonly<KeptTextNoticeProps>) {
  const { kept, isMoved, isOpening, open, discard } = useKeptOffer(props);
  if (!kept) return null;

  return (
    <div className="flex flex-wrap items-center gap-2 border-b bg-muted px-4 py-2 text-sm">
      <output>
        Your JSON from {whenEdited(kept.at)} {PROBLEMS[kept.reason]} and was not
        saved.{isMoved && " The draft changed since then."}
      </output>
      <OfferButtons
        disabled={isOpening}
        onOpen={() => void open(kept)}
        onDiscard={() => discard(kept)}
      />
    </div>
  );
}

type OfferButtonsProps = {
  disabled: boolean;
  onOpen: () => void;
  onDiscard: () => void;
};

function OfferButtons({
  disabled,
  onOpen,
  onDiscard,
}: Readonly<OfferButtonsProps>) {
  return (
    <>
      <Button size="sm" variant="outline" disabled={disabled} onClick={onOpen}>
        Open it
      </Button>
      <Button size="sm" variant="ghost" disabled={disabled} onClick={onDiscard}>
        Discard it
      </Button>
    </>
  );
}
