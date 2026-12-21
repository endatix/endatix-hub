import { Suspense } from "react";
import { readTermsBanner } from "../read-terms-banner.server";
import { TermsBannerView } from "./terms-banner-view";

/** Streams in after the shell: the standing read never delays a page. */
export function TermsBannerSlot({
  accessToken,
}: Readonly<{ accessToken?: string }>) {
  if (!accessToken) return null;
  return (
    <Suspense fallback={null}>
      <TermsBanner accessToken={accessToken} />
    </Suspense>
  );
}

async function TermsBanner({ accessToken }: Readonly<{ accessToken: string }>) {
  const banner = await readTermsBanner(accessToken);
  // Keyed by version: a dismissal or a notice never carries over to a newer one.
  return banner ? <TermsBannerView key={banner.number} {...banner} /> : null;
}
