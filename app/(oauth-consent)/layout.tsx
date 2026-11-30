import "@/app/globals.css";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Application sign-in", robots: { index: false, follow: false }, referrer: "strict-origin",
};

export default function ConsentLayout({ children }: Readonly<React.PropsWithChildren>) {
  return <html lang="en"><body><main className="mx-auto max-w-lg space-y-5 p-6">{children}</main></body></html>;
}
