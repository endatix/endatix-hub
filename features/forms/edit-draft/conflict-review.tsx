import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import type { DraftAutosave, DraftView } from "@/lib/survey-features/draft-autosave/controller";
import { DraftResolution } from "./draft-resolution";

const Review = createContext<(() => void) | undefined>(undefined);
export const useReviewConflict = () => useContext(Review);

interface Props {
  formId: string;
  scope: string;
  controller: DraftAutosave;
  view: DraftView;
  children: ReactNode;
}

export function ConflictReview({children, ...session}: Readonly<Props>) {
  const [dismissed, setDismissed] = useState<DraftView>();
  const [reopened, setReopened] = useState<DraftView>();
  const {view} = session;
  const reopen = useCallback(() => setReopened(view), [view]);
  const parked = view.status === "conflict" && dismissed === view && reopened !== view;
  const active = view.status === "conflict" || view.status === "recovery";
  return <Review.Provider value={parked ? reopen : undefined}>
    {children}
    {active && !parked && <DraftResolution {...session} recheck={reopened === view}
      dismiss={() => {setReopened(undefined); setDismissed(view);}} />}
  </Review.Provider>;
}
