import { Download, QrCode } from "lucide-react";
import { renderSVG } from "uqr";
import { ShareLinkRowHeader } from "@/components/common/share-link-row";
import { Button } from "@/components/ui/button";

/** Scanners need four empty modules around the code. */
const QUIET_ZONE = 4;

function qrCodeDataUrl(value: string): string {
  const svg = renderSVG(value, { ecc: "M", border: QUIET_ZONE });
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

type ShareQrCodeProps = { formId: string; shareUrl: string };

/** The share link as a QR code: black on white in both themes, so any scanner reads it. */
export function ShareQrCode({ formId, shareUrl }: Readonly<ShareQrCodeProps>) {
  const source = qrCodeDataUrl(shareUrl);
  return (
    <section className="flex flex-col gap-3 rounded-lg bg-surface-container-low p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex flex-col items-start gap-3">
        <ShareLinkRowHeader
          icon={QrCode}
          title="QR code"
          description="Opens the share link. Print it or show it on a screen."
        />
        <Button variant="outline" size="sm" asChild>
          <a href={source} download={`form-${formId}-qr-code.svg`}>
            <Download />
            Download QR code
          </a>
        </Button>
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element -- a generated data URL has nothing to optimize */}
      <img
        src={source}
        alt="QR code that opens the share link"
        className="size-36 shrink-0 self-center rounded-md border"
      />
    </section>
  );
}
