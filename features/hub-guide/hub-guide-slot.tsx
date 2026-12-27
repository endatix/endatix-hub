import type { ReactNode } from "react";
import type { Session } from "next-auth";
import { HubGuideProvider } from "./hub-guide-provider";
import { readHubGuide } from "./read-hub-guide.server";
import type { ReleaseEdition } from "./types";

interface HubGuideSlotProps {
  session: Session | null;
  releases: readonly ReleaseEdition[];
  children: ReactNode;
}

/** Gives the Hub what it remembers about the person. The read streams in after the page. */
export function HubGuideSlot({
  session,
  releases,
  children,
}: Readonly<HubGuideSlotProps>) {
  // Only what decides who sees a release goes to the browser: its pages load when they are opened.
  const editions = releases.map(({ edition, major }) => ({ edition, major }));
  return (
    <HubGuideProvider guide={readHubGuide(session)} releases={editions}>
      {children}
    </HubGuideProvider>
  );
}
