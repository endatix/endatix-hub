import type { Metadata } from "next";
import { PublishedPage } from "../published-page";

export const metadata: Metadata = { title: "Privacy notice" };

export default function PrivacyPage() {
  return <PublishedPage kind="privacy" title="Privacy notice" />;
}
