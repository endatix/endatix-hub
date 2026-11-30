import { createContext, useContext, useState, type ReactNode } from "react";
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
  const [dismissed, dismiss] = useState<DraftView>();
  const [reopened, reopen] = useState<DraftView>();
  const {view} = session;
  const parked = view.status === "conflict" && dismissed === view && reopened !== view;
  const active = view.status === "conflict" || view.status === "recovery";
  return <Review.Provider value={parked ? () => reopen(view) : undefined}>
    {children}
    {active && !parked && <DraftResolution {...session} recheck={reopened === view}
      dismiss={() => {reopen(undefined); dismiss(view);}} />}
  </Review.Provider>;
}
