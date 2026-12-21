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
import { recordTermsBannerNotice } from "../terms.actions";
import { formatEffectiveDate } from "./format-effective-date";
import { TERMS_REVIEW_PATH } from "./terms-paths";

interface TermsBannerViewProps {
  number: number;
  effectiveAt: string;
}

export function TermsBannerView({
  number,
  effectiveAt,
}: Readonly<TermsBannerViewProps>) {
  const [isDismissed, setIsDismissed] = useState(false);
  useBannerNotice(number);
  const pathname = usePathname();
  const reviewHref = useReviewHref(pathname);

  if (isDismissed || pathname.startsWith(TERMS_REVIEW_PATH)) return null;

  return (
    <Alert
      role="status"
      variant="info"
      className="grid-cols-[auto_1fr] items-center gap-x-2 rounded-none border-x-0 py-2 md:grid-cols-[auto_minmax(0,1fr)_auto] md:gap-x-3"
      data-slot="terms-banner"
    >
      <ScrollText aria-hidden="true" />
      <div className="col-start-2 flex min-w-0 flex-col gap-0.5 md:flex-row md:items-baseline md:gap-2">
        <AlertTitle className="col-start-auto min-h-0 shrink-0">
          Updated Terms
        </AlertTitle>
        <AlertDescription className="col-start-auto">
          They take effect on {formatEffectiveDate(effectiveAt)}. Review and
          accept them for your organization.
        </AlertDescription>
      </div>
      <AlertAction className="col-start-2 mt-1 flex items-center gap-1 md:col-start-3 md:row-start-1 md:mt-0">
        <Button asChild variant="outline" size="sm">
          <Link href={reviewHref}>Review and accept</Link>
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Dismiss"
          onClick={() => setIsDismissed(true)}
        >
          <XIcon />
        </Button>
      </AlertAction>
    </Alert>
  );
}

/** One notice per shown version; a stale version re-reads the standing. */
function useBannerNotice(number: number) {
  const router = useRouter();
  const recorded = useRef<number | null>(null);
  useEffect(() => {
    if (recorded.current === number) return;
    recorded.current = number;
    void recordTermsBannerNotice(number).then(({ stale }) => {
      if (stale) router.refresh();
    });
  }, [number, router]);
}

function useReviewHref(pathname: string): Route {
  const query = useSearchParams().toString();
  const returnUrl = query ? `${pathname}?${query}` : pathname;
  return `${TERMS_REVIEW_PATH}?${new URLSearchParams({ returnUrl })}` as Route;
}
