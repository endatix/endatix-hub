import { auth } from "@/auth";
import { AppProvider } from "@/components/providers";
import { AppOptions } from "@/components/providers/app-options";
import { AssetStorageProvider } from "@/features/asset-storage/server";
import { getClientEndatixConfig } from "@/features/config/server";
import { getRespondentBrand } from "@/lib/branding/server";
import { getPublicAssetPath } from "@/lib/hosting";
import { ROBOTS } from "@/lib/seo";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Preview",
  robots: ROBOTS.hiddenPage,
};

/**
 * The document the Preview dialog frames: a signed-in page with the respondent's look and none of
 * the Hub's sidebar or header.
 */
export default async function PreviewLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const [session, endatixConfig, brand] = await Promise.all([
    auth(),
    getClientEndatixConfig(),
    getRespondentBrand(),
  ]);

  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link
          rel="icon"
          href={getPublicAssetPath("/assets/icons/icon.svg")}
          type="image/svg+xml"
        />
      </head>
      <body style={{ margin: 0 }}>
        <AppProvider
          options={AppOptions.PublicPages}
          session={session}
          endatixConfig={endatixConfig}
          brand={brand}
        >
          <AssetStorageProvider>{children}</AssetStorageProvider>
        </AppProvider>
      </body>
    </html>
  );
}
