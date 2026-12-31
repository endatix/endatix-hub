"use client";

import { ReactNode, Suspense, useEffect, useMemo } from "react";
import { usePathname } from "next/navigation";
import posthog from "posthog-js";
import { PostHogProvider as PHProvider } from "posthog-js/react";
import {
  createPostHogConfig,
  isPostHogEnabled,
  isDebugMode,
} from "../shared/config";
import { PostHogPageView } from "./pageview";
import { PostHogUserIdentity } from "./user-identity";
import { initPostHog } from "./client";
import { Session } from "next-auth";

interface PostHogProviderProps {
  children: ReactNode;
  session?: Session | null;
}

/** A signed-in person trying a form is not a respondent, and what they type is not ours to record. */
const STAFF_PREVIEW = /^\/share\/[^/]+\/preview$/;

/**
 * PostHog analytics provider component
 * Handles initialization and user identification
 */
export function PostHogProvider({ children, session }: PostHogProviderProps) {
  const config = useMemo(() => createPostHogConfig(), []);
  const staffPreview = STAFF_PREVIEW.test(usePathname() ?? "");
  const analyticsEnabled = isPostHogEnabled(config) && !staffPreview;
  const debugMode = isDebugMode();

  useEffect(() => {
    if (!analyticsEnabled || typeof window === "undefined") return;

    try {
      initPostHog(config, {
        capturePageview: false, // We'll handle this with PostHogPageView
        disableSessionRecording: false,
      });
    } catch (error) {
      // Silently handle initialization errors to prevent app crashes
      // In a production app, you might want to log this to an error tracking service
      console.error("Failed to initialize PostHog:", error);
    }
  }, [analyticsEnabled, config, debugMode]);

  // If analytics is disabled, just render children
  if (!analyticsEnabled) {
    return <>{children}</>;
  }

  return (
    <PHProvider client={posthog}>
      {children}
      <Suspense fallback={null}>
        <PostHogPageView />
        <PostHogUserIdentity session={session} />
      </Suspense>
    </PHProvider>
  );
}
