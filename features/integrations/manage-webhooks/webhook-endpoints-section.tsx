import { auth } from "@/auth";
import { HubPageLoadError } from "@/components/error-handling/error-page";
import { EndatixApi } from "@/lib/endatix-api";
import { WebhookEndpoints, type WebhookDetails } from "@/lib/endatix-api/webhook-endpoints/webhook-endpoints";
import { parsePagedSearchParams, type PagedSearchParams } from "@/lib/list-page/parse-paged-search-params";
import { Result, toResult } from "@/lib/result";
import { NoWebhookEvents, WebhooksUnavailable } from "../ui/webhook-notice";
import { saveEndpointAction } from "./save-endpoint.action";
import { WebhookPanel } from "./webhook-panel";
import { EndpointPaging } from "./endpoint-paging";
import type { EndpointRow } from "./types";

type Props = { formId: string | null; query: PagedSearchParams };
const errors = { fallbackMessage: "Could not load webhooks.", logMessage: "Webhook management load failed.", loggerName: "integrations.webhooks" };

function toRow(endpoint: WebhookDetails): EndpointRow {
  return {
    id: endpoint.id, version: String(endpoint.version), enabled: endpoint.isEnabled,
    url: endpoint.url, description: endpoint.name ?? "", events: endpoint.events,
    secretHint: endpoint.signingSecretHint,
    configurationMessage: endpoint.configurationMessage,
  };
}

export async function WebhookEndpointsSection({ formId, query }: Readonly<Props>) {
  const session = await auth();
  const endpoints = new WebhookEndpoints(new EndatixApi(session?.accessToken));
  const [list, catalog] = await Promise.all([endpoints.list(formId, parsePagedSearchParams(query, 25)), endpoints.listAllEventNames()]);
  const rows = toResult(list, errors);
  if (Result.isError(rows)) return rows.statusCode === 404 ? <WebhooksUnavailable /> : <HubPageLoadError result={rows} />;
  const names = toResult(catalog, errors);
  if (Result.isError(names)) return names.statusCode === 404 ? <WebhooksUnavailable /> : <HubPageLoadError result={names} />;
  const scope = formId === null ? "tenant" : "form";
  const events = names.value.filter(name => scope === "tenant" || name !== "form_created");
  if (!events.length) return <NoWebhookEvents />;
  const { items, ...paging } = rows.value;
  return (
    <>
      <WebhookPanel scope={scope} endpoints={items.map(item => toRow(item))} events={events} submit={saveEndpointAction.bind(null, formId)} />
      <EndpointPaging {...paging} />
    </>
  );
}
