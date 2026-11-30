"use client";

import { useEffect, useRef } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { useTrackEvent } from "@/features/analytics/posthog";
import { containsPrivateConsentPath } from "./redact-link-tokens";

const POSTHOG_PAGEVIEW = "$pageview";

interface PostHogPageViewProps {
  /**
   * Optional callback to customize properties sent with page view event
   */
  getPageProperties?: (
    pathname: string,
    searchParams: URLSearchParams,
  ) => Record<string, string | number | boolean | null>;
}

function pageProperties(path: string, search: string) {
  const url = window.location.origin + path + (search ? `?${search}` : "");
  const referrer = document.referrer;
  if (containsPrivateConsentPath(url) || containsPrivateConsentPath(referrer)) return null;
  return { url, path, referrer, title: document.title, search: search || null };
}

/**
 * Component that automatically tracks page views
 * Place this in your app layout or specific pages where you want to track views
 */
export function PostHogPageView({
  getPageProperties,
}: PostHogPageViewProps = {}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const previousPathRef = useRef<string | null>(null);
  const { trackEvent } = useTrackEvent();

  useEffect(() => {
    // Skip tracking if the path hasn't changed
    if (previousPathRef.current === pathname) {
      return;
    }

    const baseProperties = pageProperties(pathname, searchParams?.toString() ?? "");
    if (!baseProperties) return;

    // Add custom properties if provided
    const customProperties = getPageProperties
      ? getPageProperties(pathname, searchParams as URLSearchParams)
      : {};

    // Track the page view event with combined properties
    trackEvent(POSTHOG_PAGEVIEW, {
      ...baseProperties,
      ...customProperties,
      timestamp: new Date().toISOString(),
    });

    // Update the previous path
    previousPathRef.current = pathname;
  }, [pathname, searchParams, getPageProperties, trackEvent]);

  return null;
}
