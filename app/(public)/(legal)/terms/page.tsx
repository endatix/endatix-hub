import type { Metadata } from "next";
import { PublishedPage } from "../published-page";

export const metadata: Metadata = { title: "Terms of Use" };

export default function TermsPage() {
  return <PublishedPage kind="terms" title="Terms of Use" />;
}
