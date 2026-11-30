"use client";

import { PagedTableFooter, createPagedTableFooterProps } from "@/components/table/paged-table-footer";
import type { NormalizedPagedResponse } from "@/lib/endatix-api/shared/paged-response";
import { useUrlSearchParamsUpdater } from "@/lib/utils/hooks/use-url-search-params-updater.hook";

type Paging = Omit<NormalizedPagedResponse<never>, "items">;

export function EndpointPaging(paging: Readonly<Paging>) {
  const { updateUrl } = useUrlSearchParamsUpdater();
  if (!paging.totalRecords && paging.page === 1) return null;
  const footer = createPagedTableFooterProps(paging, "endpoints", updateUrl);
  return <PagedTableFooter {...footer} variant="surface" />;
}
