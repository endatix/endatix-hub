import type { Dispatch, RefObject, SetStateAction } from "react";
import type { FormDraft } from "@/lib/endatix-api/forms/draft-types";
import { isLiveSince, type PublishView } from "./publish-view";

type ColleaguesPublishOptions = {
  latest: RefObject<FormDraft>;
  isUnsaved: boolean;
  /** Reads what became of the draft, and returns it. The canvas keeps its survey. */
  readAgain: () => Promise<FormDraft>;
  setView: Dispatch<SetStateAction<PublishView>>;
};

/** Looks whether a colleague published the form since this page read it, and says so instead of asking. */
export function useColleaguesPublish({
  latest,
  isUnsaved,
  readAgain,
  setView,
}: ColleaguesPublishOptions) {
  return async () => {
    const asked = latest.current;
    // A failed read says nothing: the start itself then finds the publish.
    const head = await readAgain().catch(() => undefined);
    if (!head || isUnsaved || !isLiveSince(asked, head)) return;
    setView((shown) =>
      shown.step === "confirm"
        ? { step: "alreadyLive", number: head.activeNumber }
        : shown,
    );
  };
}
