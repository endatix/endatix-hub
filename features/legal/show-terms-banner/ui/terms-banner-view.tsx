"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { Route } from "next";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ScrollText, XIcon } from "lucide-react";
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { isTermsStale } from "../../shared/terms-result";
import { EffectiveDate } from "../../ui/effective-date";
import { isTermsPage, TERMS_REVIEW_PATH } from "../../ui/terms-paths";
import { recordTermsBannerNotice } from "../record-banner-notice.action";

interface TermsBannerViewProps {
  number: number;
  effectiveAt: string;
}

/** Stays out of the review page, and records no notice there. */
export function TermsBannerView(props: Readonly<TermsBannerViewProps>) {
  const pathname = usePathname();
  const [isDismissed, setIsDismissed] = useState(false);
  if (isDismissed || isTermsPage(pathname)) return null;
  return <ShownBanner {...props} onDismiss={() => setIsDismissed(true)} />;
}

function ShownBanner({
  number,
  effectiveAt,
  onDismiss,
}: Readonly<TermsBannerViewProps & { onDismiss: () => void }>) {
  useBannerNotice(number);
  return (
    <Alert
      role="status"
      variant="info"
      className="grid-cols-[auto_1fr] items-center gap-x-2 rounded-none border-x-0 py-2 md:grid-cols-[auto_minmax(0,1fr)_auto] md:gap-x-3"
      data-slot="terms-banner"
    >
      <ScrollText aria-hidden="true" />
      <BannerText effectiveAt={effectiveAt} />
      <BannerActions onDismiss={onDismiss} />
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

function BannerActions({ onDismiss }: Readonly<{ onDismiss: () => void }>) {
  return (
    <AlertAction className="col-start-2 mt-1 flex items-center gap-1 md:col-start-3 md:row-start-1 md:mt-0">
      <Button asChild variant="outline" size="sm">
        <Link href={useReviewHref()}>Review and accept</Link>
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label="Dismiss"
        onClick={onDismiss}
      >
        <XIcon />
      </Button>
    </AlertAction>
  );
}

/** One notice per shown version; a stale version re-reads the standing. */
function useBannerNotice(number: number) {
  const router = useRouter();
  const recorded = useRef<number | null>(null);
  useEffect(() => {
    if (recorded.current === number) return;
    recorded.current = number;
    void recordTermsBannerNotice(number).then((result) => {
      if (isTermsStale(result)) router.refresh();
    });
  }, [number, router]);
}

function useReviewHref(): Route {
  const pathname = usePathname();
  const query = useSearchParams().toString();
  const returnUrl = query ? `${pathname}?${query}` : pathname;
  return `${TERMS_REVIEW_PATH}?${new URLSearchParams({ returnUrl })}` as Route;
}
