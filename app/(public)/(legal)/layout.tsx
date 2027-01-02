import "@/app/globals.css";
import { auth } from "@/auth";
import { AppProvider } from "@/components/providers";
import { AppOptions } from "@/components/providers/app-options";
import { getClientEndatixConfig } from "@/features/config/server";
import { brandLayoutMetadata, getBrand } from "@/lib/branding/server";
import { BrandLogo } from "@/lib/branding/client";
import { geistMono, geistSans } from "@/lib/fonts/geist-local";
import { getMetadataBase } from "@/lib/seo";
import type { Metadata } from "next";

export async function generateMetadata(): Promise<Metadata> {
  return {
    ...(await brandLayoutMetadata({ titleTemplate: true })),
    metadataBase: getMetadataBase(),
  };
}

/** The published Terms and Privacy notice: signed-out pages anyone can read. */
export default async function LegalPagesLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const [session, endatixConfig, brand] = await Promise.all([
    auth(),
    getClientEndatixConfig(),
    getBrand(),
  ]);

  return (
    <html lang="en" suppressHydrationWarning>
      <head />
      <body className={`${geistSans.variable} ${geistMono.variable}`}>
        <AppProvider
          options={AppOptions.PublicPages}
          session={session}
          endatixConfig={endatixConfig}
          brand={brand}
        >
          <main className="mx-auto grid w-full max-w-3xl gap-8 p-6">
            <BrandLogo className="h-8 w-auto" priority />
            {children}
          </main>
        </AppProvider>
      </body>
    </html>
  );
}
