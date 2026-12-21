"use client";

import { useEffect, useState } from "react";
import { ScrollText, XIcon } from "lucide-react";
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { withBasePath } from "@/lib/hosting/base-path";
import { EffectiveDate } from "../../ui/effective-date";
import { isTermsPage, TERMS_REVIEW_PATH } from "../../ui/terms-paths";
import { recordTermsBannerNotice } from "../record-banner-notice.action";
import {
  type BrowserLocation,
  useBrowserLocation,
} from "./use-browser-location";

interface TermsBannerViewProps {
  number: number;
  effectiveAt: string;
  /** Scopes the once-per-session notice; empty when the token names none. */
  tenantId: string;
}

/**
 * Stays out of the review page, and records no notice there.
 *
 * Reads the address from `window.location`, not `next/navigation`: a client
 * file here that imports `next/navigation` or `next/link` makes Turbopack ship
 * a shared chunk twice on every public route (+11.6 KB gzip).
 */
export function TermsBannerView(props: Readonly<TermsBannerViewProps>) {
  const location = useBrowserLocation();
  const [isDismissed, setIsDismissed] = useState(false);
  if (!location || isDismissed || isTermsPage(location.pathname)) return null;
  return (
    <ShownBanner
      {...props}
      location={location}
      onDismiss={() => setIsDismissed(true)}
    />
  );
}

const BANNER_LAYOUT =
  "grid-cols-[auto_1fr] items-center gap-x-2 rounded-none border-x-0 py-2 md:grid-cols-[auto_minmax(0,1fr)_auto] md:gap-x-3";

interface ShownBannerProps extends TermsBannerViewProps {
  location: BrowserLocation;
  onDismiss: () => void;
}

function ShownBanner(props: Readonly<ShownBannerProps>) {
  const { number, effectiveAt, tenantId, location, onDismiss } = props;
  useBannerNotice(tenantId, number);
  return (
    <Alert
      role="region"
      aria-label="Updated Terms notice"
      variant="info"
      className={BANNER_LAYOUT}
      data-slot="terms-banner"
    >
      <ScrollText aria-hidden="true" />
      <BannerText effectiveAt={effectiveAt} />
      <BannerActions reviewHref={reviewHref(location)} onDismiss={onDismiss} />
    </Alert>
  );
}

function BannerText({ effectiveAt }: Readonly<{ effectiveAt: string }>) {
  return (
    <div className="col-start-2 flex min-w-0 flex-col gap-0.5 md:flex-row md:items-baseline md:gap-2">
      <AlertTitle className="col-start-auto min-h-0 shrink-0">
        Updated Terms
      </AlertTitle>
      <AlertDescription className="col-start-auto">
        <p>
          They take effect on <EffectiveDate value={effectiveAt} />. Review and
          accept them for your organization.
        </p>
      </AlertDescription>
    </div>
  );
}

function BannerActions({
  reviewHref,
  onDismiss,
}: Readonly<{ reviewHref: string; onDismiss: () => void }>) {
  return (
    <AlertAction className="col-start-2 mt-1 flex items-center gap-1 md:col-start-3 md:row-start-1 md:mt-0">
      <Button asChild variant="outline" size="sm">
        <a href={reviewHref}>Review and accept</a>
      </Button>
      <DismissButton onDismiss={onDismiss} />
    </AlertAction>
  );
}

function DismissButton({ onDismiss }: Readonly<{ onDismiss: () => void }>) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      aria-label="Dismiss Terms notice"
      onClick={(event) => {
        focusMain(event.currentTarget);
        onDismiss();
      }}
    >
      <XIcon />
    </Button>
  );
}

/** The banner unmounts on dismiss: hand focus to the main landmark, not `<body>`. */
function focusMain(from: HTMLElement) {
  const main = from.closest("main");
  if (!main) return;
  if (!main.hasAttribute("tabindex")) main.setAttribute("tabindex", "-1");
  main.focus({ preventScroll: true });
}

/**
 * One notice per tenant and version in a browser session, across remounts and
 * reloads. A stale version refreshes from the action.
 */
function useBannerNotice(tenantId: string, number: number) {
  useEffect(() => {
    if (!claimNotice(`endatix:terms-banner-notice:${tenantId}:${number}`))
      return;
    void recordTermsBannerNotice(number);
  }, [tenantId, number]);
}

/** False when this session already recorded the notice. Without storage, records each mount. */
function claimNotice(key: string): boolean {
  try {
    if (window.sessionStorage.getItem(key)) return false;
    window.sessionStorage.setItem(key, "1");
  } catch {
    // Storage is off (private mode, a quota): the API stores the notice once anyway.
  }
  return true;
}

function reviewHref(location: BrowserLocation): string {
  const returnUrl = `${location.pathname}${location.search}`;
  return withBasePath(
    `${TERMS_REVIEW_PATH}?${new URLSearchParams({ returnUrl })}`,
  );
}
