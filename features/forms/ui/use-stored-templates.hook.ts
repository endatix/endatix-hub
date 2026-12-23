"use client";

import { useEffect, useState } from "react";
import { getTemplatesAction } from "@/features/form-templates/application/get-templates.action";
import { Result } from "@/lib/result";
import type { TemplateChoice } from "./template-choice";

const LOAD_ERROR = "Failed to load templates";

export interface StoredTemplates {
  loading: boolean;
  error?: string;
  choices: TemplateChoice[];
}

/** The organization's own templates, as choices. */
export function useStoredTemplates(): StoredTemplates {
  const [stored, setStored] = useState<StoredTemplates>({
    loading: true,
    choices: [],
  });

  useEffect(() => {
    const fail = (error: string) =>
      setStored({ loading: false, error, choices: [] });

    getTemplatesAction()
      .then((result) => {
        // A refused read redirects and resolves to nothing.
        if (result === undefined) return;
        if (Result.isError(result)) {
          fail(result.message || LOAD_ERROR);
          return;
        }
        const choices = result.value.map(
          (template): TemplateChoice => ({ kind: "stored", template }),
        );
        setStored({ loading: false, choices });
      })
      .catch(() => fail(LOAD_ERROR));
  }, []);

  return stored;
}
