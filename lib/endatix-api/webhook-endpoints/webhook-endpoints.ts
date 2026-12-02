import { isFormVersion, validateEndatixId } from "@/lib/utils/type-validators";
import { Result } from "@/lib/result/result";
import type { EndatixApi, RequestOptions } from "../endatix-api";
import { ApiResult } from "../shared/api-result";
import { ifMatch } from "../shared/if-match";
import { normalizePagedResponse, type NormalizedPagedResponse } from "../shared/paged-response";
import { appendPagingQueryParams, buildEndpointWithQuery } from "../shared/query-params";
import type { IPagedRequest, PagedResponse } from "../shared/types";

type Configuration = { url: string; name: string | null; events: string[] };
type Address = { id: string; version: string };
export type WebhookChange =
  | ({ kind: "create" } & Configuration)
  | ({ kind: "edit" } & Address & Configuration)
  | ({ kind: "enable" | "disable" | "rotate" | "delete" } & Address);

export type WebhookDetails = Address & Configuration & {
  formId: string | null;
  isEnabled: boolean;
  signingSecretHint: string;
  configurationMessage: string | null;
  source: string;
};
type Receipt = { endpoint: WebhookDetails; signingSecret?: string; previousValidUntil?: string | null };
/** A signing secret shown once, with the expiry of the secret it replaced. */
export type SecretReceipt = { secret: string; previousValidUntil: string | null };

const LIST_ALL_MAX_PAGES = 50;
const CATALOG_PAGE_SIZE = 100;

function collection(formId: string | null) {
  if (formId === null) return Result.success("/tenant-settings/webhook-endpoints");
  const id = validateEndatixId(formId, "formId");
  if (Result.isError(id)) return id;
  return Result.success(`/forms/${id.value}/webhook-endpoints`);
}

export function buildWebhookListEndpoint(path: string, paging: IPagedRequest) {
  const params = new URLSearchParams();
  appendPagingQueryParams(params, paging, { page: 1, pageSize: 25 });
  return buildEndpointWithQuery(path, params);
}

function mutation(path: string, change: WebhookChange): [string, RequestOptions] {
  if (change.kind === "create") {
    const { url, events, name } = change;
    return [path, { method: "POST", body: { url, events, name } }];
  }
  const item = `${path}/${change.id}`;
  const { headers } = ifMatch(change.version);
  if (change.kind === "edit") {
    const { url, events, name } = change;
    return [item, { method: "PUT", body: { url, events, name }, headers }];
  }
  if (change.kind === "delete") return [item, { method: "DELETE", headers }];
  return [`${item}/${change.kind}`, { method: "POST", headers }];
}

function toSecretReceipt(receipt: Receipt): ApiResult<SecretReceipt> {
  if (!receipt.signingSecret) return ApiResult.serverError("The API did not return the issued signing secret.");
  return ApiResult.success({ secret: receipt.signingSecret, previousValidUntil: receipt.previousValidUntil ?? null });
}

export class WebhookEndpoints {
  constructor(private readonly api: Pick<EndatixApi, "request">) {}

  async list(formId: string | null, paging: IPagedRequest): Promise<ApiResult<NormalizedPagedResponse<WebhookDetails>>> {
    const path = collection(formId);
    if (Result.isError(path)) return ApiResult.validationError(path.message);
    const url = buildWebhookListEndpoint(path.value, paging);
    const result = await this.api.request<PagedResponse<WebhookDetails>>(url);
    if (!result.success) return result;
    return ApiResult.success(normalizePagedResponse(result.data));
  }

  /** Drains the event catalog: the endpoint form offers every event at once, with no paging. */
  async listAllEventNames(): Promise<ApiResult<string[]>> {
    const names: string[] = [];
    for (let page = 1; page <= LIST_ALL_MAX_PAGES; page++) {
      const url = buildWebhookListEndpoint("/webhooks/events", { page, pageSize: CATALOG_PAGE_SIZE });
      const result = await this.api.request<PagedResponse<{ eventName: string }>>(url);
      if (!result.success) return result;
      const events = normalizePagedResponse(result.data);
      names.push(...events.items.map(event => event.eventName));
      if (!events.hasNextPage) return ApiResult.success(names);
    }
    return ApiResult.serverError(`Could not load the webhook event catalog (stopped after ${LIST_ALL_MAX_PAGES} pages).`);
  }

  async change(formId: string | null, change: WebhookChange): Promise<ApiResult<SecretReceipt | null>> {
    const path = collection(formId);
    if (Result.isError(path)) return ApiResult.validationError(path.message);
    if (change.kind !== "create") {
      const id = validateEndatixId(change.id, "endpointId");
      if (Result.isError(id)) return ApiResult.validationError(id.message);
      if (!isFormVersion(change.version)) return ApiResult.validationError("Invalid endpoint version.");
    }
    const [url, options] = mutation(path.value, change);
    if (change.kind === "create" || change.kind === "rotate") {
      const result = await this.api.request<Receipt>(url, options);
      return result.success ? toSecretReceipt(result.data) : result;
    }
    const result = await this.api.request<WebhookDetails>(url, options);
    return result.success ? ApiResult.success(null) : result;
  }
}
