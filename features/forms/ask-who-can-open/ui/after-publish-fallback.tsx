import { FormAccessLine } from "../../share-form/ui/form-access-line";
import { getShareUrl } from "../../share-form/share-links";
import type { WhoCanOpenQuestion } from "../use-who-can-open";
import { AccessNotKnown, CheckingAccess } from "./access-unknown";

type AfterPublishFallbackProps = {
  formId: string;
  isFirst: boolean;
  question: WhoCanOpenQuestion;
  onNavigate: () => void;
};

/** Who can open the form and its link as text, for when `after-publish-chunk` could not load. */
export function AfterPublishFallback({
  formId,
  isFirst,
  question: { known, refusal, readAnew },
  onNavigate,
}: Readonly<AfterPublishFallbackProps>) {
  if (known === undefined) return <CheckingAccess />;
  return (
    <>
      {known ? (
        <FormAccessLine {...known} onNavigate={onNavigate} />
      ) : (
        <AccessNotKnown
          refusal={refusal}
          onCheckAgain={() => void readAnew()}
        />
      )}
      {(isFirst || known?.access.isEnabled === false) && (
        <div className="text-sm">
          <p className="font-medium">Share link</p>
          <p className="break-all select-all">{getShareUrl(formId)}</p>
        </div>
      )}
    </>
  );
}
