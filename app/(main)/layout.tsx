import "@/app/globals.css";
import { auth } from "@/auth";
import { AppProvider } from "@/components/providers";
import { geistMono, geistSans } from "@/lib/fonts/geist-local";
import { getOsClass } from "@/lib/utils/next-utils";
import { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { getMetadataBase } from "@/lib/seo";
import { getClientEndatixConfig } from "@/features/config/server";
import {
  brandKeywords,
  brandLayoutMetadata,
  getBrand,
} from "@/lib/branding/server";
import { HubGuideProvider } from "@/features/hub-guide/hub-guide-provider";
import { readHubGuide } from "@/features/hub-guide/read-hub-guide.server";
import { SupportAccessBannerSlot } from "@/features/platform-admin/assume-tenant/ui/support-access-banner-slot";
import { TermsBannerSlot } from "@/features/legal/show-terms-banner/ui/terms-banner-slot";
import { RELEASES } from "@/features/whats-new/releases";

export async function generateMetadata(): Promise<Metadata> {
  const brand = await getBrand();
  return {
    ...(await brandLayoutMetadata()),
    metadataBase: getMetadataBase(),
    description: "Customizable form management platform",
    generator: brand.shortName,
    keywords: [...brandKeywords(brand), "forms-management", "ai-form-builder"],
  };
}

/** Only what decides who sees a release: its pages load when someone opens them. */
const RELEASE_EDITIONS = RELEASES.map(({ edition, major }) => ({
  edition,
  major,
}));

interface RootLayoutProps {
  children: React.ReactNode;
  header: React.ReactNode;
  nav: React.ReactNode;
}

export default async function RootLayout({
  children,
  header,
  nav,
}: Readonly<RootLayoutProps>) {
  const [requestHeaders, session, cookieStore, endatixConfig, brand] =
    await Promise.all([
      headers(),
      auth(),
      cookies(),
      getClientEndatixConfig(),
      getBrand(),
    ]);
  const osClass = getOsClass(requestHeaders);
  const sidebarValue = cookieStore.get("sidebar_state");
  const defaultSidebarOpen = sidebarValue?.value === "true";

  return (
    <html lang="en" className={osClass} suppressHydrationWarning>
      <head />
      <body className={`${geistSans.variable} ${geistMono.variable}`}>
        <AppProvider
          session={session}
          sidebarDefaultOpen={defaultSidebarOpen}
          endatixConfig={endatixConfig}
          brand={brand}
        >
          <HubGuideProvider
            guide={readHubGuide(session)}
            releases={RELEASE_EDITIONS}
          >
            {nav}
            <main data-slot="sidebar-inset">
              <SupportAccessBannerSlot accessToken={session?.accessToken} />
              <TermsBannerSlot accessToken={session?.accessToken} />
              {header}
              <div data-slot="content-wrapper">{children}</div>
            </main>
          </HubGuideProvider>
        </AppProvider>
      </body>
    </html>
  );
}
