"use client";

import { useEffect } from "react";
import type { SurveyCreatorModel } from "survey-creator-core";
import { attachCreatorJournal } from "@/lib/survey-features/draft-autosave/creator-journal";
import { showDefinition } from "@/lib/survey-features/survey-design/ui";
import { parseSurveyJson } from "@/lib/survey-js";
import { useDraftSession } from "./draft-session";

/** Shows the open draft on the designer's canvas and records each edit into its autosave. */
export function useDraftCanvas(creator: SurveyCreatorModel | null) {
  const session = useDraftSession();
  const controller = session?.controller;
  const bindCanvas = session?.bindCanvas;
  useEffect(() => {
    if (!creator || !controller || !bindCanvas) return;
    const show = (jsonData: string) =>
      showDefinition(creator, parseSurveyJson(jsonData) ?? {});
    show(controller.localDocument);
    const journal = attachCreatorJournal(creator, controller, show);
    const unbind = bindCanvas(journal.load);
    return () => {
      unbind();
      journal.detach();
    };
  }, [creator, controller, bindCanvas]);
}
