"use client";

import type { Ref } from "react";
import { Link2 } from "lucide-react";
import { ShareLinkRow } from "@/components/common/share-link-row";
import type { FormShare } from "../form-access";
import { getShareUrl } from "../share-links";
import { CopyFormLinkButton } from "./copy-form-link-button";
import { FormAccessLine } from "./form-access-line";
import { ShareEmbedCode } from "./share-embed-code";
import { ShareQrCode } from "./share-qr-code";

type SharePanelProps = {
  formId: string;
  share: FormShare;
  /** The main action, for a dialog that opens with the keyboard on it. */
  copyButtonRef?: Ref<HTMLButtonElement>;
  /** Called when the panel sends the reader to the settings page. */
  onNavigate?: () => void;
};

/**
 * Everything needed to share a form: who can open it, its link, a QR code and the embed code.
 * Render it in the browser only, such as in an overlay: the link needs the site's address.
 */
export function SharePanel({
  formId,
  share,
  copyButtonRef,
  onNavigate,
}: Readonly<SharePanelProps>) {
  const shareUrl = getShareUrl(formId);
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <FormAccessLine {...share} onNavigate={onNavigate} />
      <ShareLinkRow
        icon={Link2}
        title="Share link"
        description="Send this link to the people who should answer."
        value={shareUrl}
        actions={
          <CopyFormLinkButton
            ref={copyButtonRef}
            formId={formId}
            access={share.access}
            look="labelled"
          />
        }
      />
      <ShareQrCode formId={formId} shareUrl={shareUrl} />
      <ShareEmbedCode formId={formId} />
    </div>
  );
}
