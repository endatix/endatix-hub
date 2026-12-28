import type { ReactNode } from "react";
import type { AudiencePageData } from "@/features/audience/get-audience-page";
import type { AudienceUsage } from "@/lib/personalization/coverage";
import type { LinksWaitFor } from "../../generate-links/links-wait-for";
import type { AudienceView } from "../audience-view";
import { AudiencePageClient } from "./audience-page-client";

type AudiencePageShellProps = {
  formId: string;
  /** The form's workspace header, composed by the route so this feature does not import forms. */
  header: ReactNode;
  view: AudienceView;
  data: AudiencePageData;
  /** Whitelisted list query (`page`, `pageSize`, `view`, `test`) for Back from a participant. */
  listSearch: string;
  /** What the saved form reads of its variables; `null` leaves the coverage out. */
  usage: AudienceUsage | null;
  /** What has to happen before a personalized link opens; absent when it opens now. */
  linksWaitFor?: LinksWaitFor;
};

export function AudiencePageShell({
  header,
  ...client
}: Readonly<AudiencePageShellProps>) {
  return (
    <div className="container py-6">
      {header}
      <AudiencePageClient {...client} />
    </div>
  );
}
