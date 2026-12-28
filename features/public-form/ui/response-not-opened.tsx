"use client";

import { keepAgain } from "@/features/public-form/application/carried-answers";
import { reloadPage } from "@/lib/utils/reload-page";
import { TriangleAlert } from "lucide-react";
import { RespondentScreen } from "./respondent-screen";
import { respondentString } from "./respondent-strings";
import type { NotOpened } from "./use-survey-model.hook";

type ResponseNotOpenedProps = {
  formId: string;
  notOpened: NotOpened;
  isEmbed: boolean;
  /** The person is on this page now, so the host may bring the screen into view. */
  onSeen: () => void;
};

/** Says that the new response could not be opened, instead of an empty form in place of the promised answers. */
export function ResponseNotOpened({
  formId,
  notOpened: { model, kept },
  isEmbed,
  onSeen,
}: Readonly<ResponseNotOpenedProps>) {
  // The page load opens the response again, or says why the form takes none. Kept from now on, as on the
  // expired screen: the person asks for them, however long this screen was open.
  const tryAgain = () => {
    keepAgain(formId, kept);
    reloadPage();
  };

  return (
    <RespondentScreen
      action={respondentString(model, "hubTryAgain")}
      heading={respondentString(model, "hubNotOpenedTitle")}
      icon={TriangleAlert}
      isEmbed={isEmbed}
      message={[respondentString(model, "hubNotOpened")]}
      onAction={tryAgain}
      onSeen={onSeen}
      tone="warning"
    />
  );
}
