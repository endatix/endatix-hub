import "@/app/globals.css";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Review draft edit",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

// A review contains unpublished form contents. Keep it outside client analytics
// and the editor shell; neither needs the review or the browser session.
export default function DraftReviewLayout({
  children,
}: Readonly<React.PropsWithChildren>) {
  return (
    <html lang="en">
      <body>
        <main className="mx-auto max-w-3xl space-y-6 p-6">{children}</main>
      </body>
    </html>
  );
}
