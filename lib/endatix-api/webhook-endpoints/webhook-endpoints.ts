import { validateEndatixId } from "@/lib/utils/type-validators";
import { Result } from "@/lib/result/result";
import type { EndatixApi, RequestOptions } from "../endatix-api";
import { ApiResult } from "../shared/api-result";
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
type Receipt = { endpoint: WebhookDetails; signingSecret: string };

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
  const headers = { "If-Match": `"${change.version}"` };
  if (change.kind === "edit") {
    const { url, events, name } = change;
    return [item, { method: "PUT", body: { url, events, name }, headers }];
  }
  if (change.kind === "delete") return [item, { method: "DELETE", headers }];
  return [`${item}/${change.kind}`, { method: "POST", headers }];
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

  async eventNames(): Promise<ApiResult<string[]>> {
    const names: string[] = [];
    for (let page = 1; page <= 50; page++) {
      const url = buildWebhookListEndpoint("/webhooks/events", { page, pageSize: 100 });
      const result = await this.api.request<PagedResponse<{ eventName: string }>>(url);
      if (!result.success) return result;
      const events = normalizePagedResponse(result.data);
      names.push(...events.items.map(event => event.eventName));
      if (!events.hasNextPage) return ApiResult.success(names);
    }
    return ApiResult.serverError("Could not load the complete webhook event catalog.");
  }

  async change(formId: string | null, change: WebhookChange): Promise<ApiResult<string | null>> {
    const path = collection(formId);
    if (Result.isError(path)) return ApiResult.validationError(path.message);
    if (change.kind !== "create") {
      const id = validateEndatixId(change.id, "endpointId");
      if (Result.isError(id)) return ApiResult.validationError(id.message);
      if (!/^[1-9]\d*$/.test(change.version)) return ApiResult.validationError("Invalid endpoint version.");
    }
    const [url, options] = mutation(path.value, change);
    if (change.kind === "create" || change.kind === "rotate") {
      const result = await this.api.request<Receipt>(url, options);
      return result.success ? ApiResult.success(result.data.signingSecret) : result;
    }
    const result = await this.api.request<WebhookDetails>(url, options);
    return result.success ? ApiResult.success(null) : result;
  }
}
