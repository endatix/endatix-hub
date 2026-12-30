"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import type { KeptText } from "@/lib/survey-features/draft-autosave/text-copies";
import type { TextKeeper } from "./text-keeper";
import { whenEdited } from "./when-edited";

const PROBLEMS: Record<KeptText["reason"], string> = {
  error: "has an error",
  number: "has a number that is too long",
};
const NOT_SHOWN =
  "The JSON tab could not show it. Save or undo what is there first.";

function useIsMoved(keeper: TextKeeper, kept: KeptText | undefined) {
  const [moved, setMoved] = useState<KeptText>();
  useEffect(() => {
    if (!kept) return;
    void keeper.isMoved(kept).then((is) => setMoved(is ? kept : undefined));
  }, [keeper, kept]);
  return !!kept && moved === kept;
}

type KeptTextNoticeProps = {
  keeper: TextKeeper;
  /** Puts the text in the JSON tab; `false` when it does not take it. */
  openText: (text: string) => boolean;
};

/** Opening makes the text this tab's own, so it may be refused. */
function useOpening({ keeper, openText }: KeptTextNoticeProps) {
  const [isOpened, setIsOpened] = useState(false);
  const [isOpening, setIsOpening] = useState(false);

  const open = async (text: KeptText) => {
    setIsOpening(true);
    const isShown = await keeper.open(text, () => openText(text.text));
    // Still offered: the JSON tab did not take it. Gone: another tab has it.
    if (!isShown && keeper.offered().includes(text)) toast.error(NOT_SHOWN);
    setIsOpened(isShown);
    setIsOpening(false);
  };

  return { isOpened, isOpening, open };
}

/** The newest text left, and what the author can do with it. */
function useKeptOffer(props: KeptTextNoticeProps) {
  const { keeper } = props;
  const { isOpened, isOpening, open } = useOpening(props);
  const [, setDiscarded] = useState(0);
  const offered = keeper.offered()[0];
  const isMoved = useIsMoved(keeper, offered);
  const discard = (text: KeptText) => {
    keeper.discard(text);
    setDiscarded((count) => count + 1);
  };

  return {
    kept: isOpened ? undefined : offered,
    isMoved,
    isOpening,
    open,
    discard,
  };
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
