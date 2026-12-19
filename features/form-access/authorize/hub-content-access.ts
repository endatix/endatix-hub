import type { Form, FormTemplate } from "@/types";
import { ApiErrorType, ApiResult, EndatixApi } from "@/lib/endatix-api";
import { parseSurveyJson } from "@/lib/survey-js";
import type { HubStorageScope } from "../types";
import { collectAuthoredContentSources } from "../assert-path/authored-content-sources";

/** The form or template a content object is stored under. */
export interface ContentItem {
  kind: "form" | "template";
  id: string;
}

const CONTENT_ITEM_KEY = /^([ft])\/([^/]+)\//;

/** The item a content key (`f/{formId}/…`, `t/{templateId}/…`) is stored under, or null. */
function contentItemOf(blobName: string): ContentItem | null {
  const match = CONTENT_ITEM_KEY.exec(blobName);
  if (!match) return null;
  return { kind: match[1] === "f" ? "form" : "template", id: match[2] };
}

/** API answers that mean the caller's tenant has no such item it may open. */
const NOT_OWNED = new Set<ApiErrorType | null>([
  ApiErrorType.NotFoundError,
  ApiErrorType.ForbiddenError,
  ApiErrorType.ValidationError,
]);

/** The API could not say whether the caller's tenant owns the item (an outage, a lapsed session). */
export class ContentItemReadError extends Error {
  constructor(item: ContentItem, cause: string | null) {
    super(`Could not read ${item.kind} ${item.id}: ${cause ?? "unknown error"}`);
    this.name = "ContentItemReadError";
  }
}

function scopeItemOf(scope: HubStorageScope): ContentItem | null {
  if (scope.formId) return { kind: "form", id: scope.formId };
  if (scope.templateId) return { kind: "template", id: scope.templateId };
  return null;
}

/** What one Hub request may do with content objects. */
export interface HubContentAccess {
  /**
   * Whether the caller's tenant owns the item; a missing and a foreign item answer the same.
   * Rejects with {@link ContentItemReadError} when the API gives no answer.
   */
  ownsItem(item: ContentItem): Promise<boolean>;
  /**
   * Whether the caller may read the content object: its item is the caller's own, or the request's own
   * scope item uses it (a copy from a template or form that is gone, or one the caller cannot open).
   */
  canReadObject(blobName: string, canonicalUrl: string | null): Promise<boolean>;
}

type ItemRead = Promise<ApiResult<Form | FormTemplate>>;

class CallerContentAccess implements HubContentAccess {
  private readonly api: EndatixApi;
  private readonly reads = new Map<string, ItemRead>();
  private scopeSources?: Promise<Set<string>>;

  constructor(
    accessToken: string | undefined,
    private readonly scope: HubStorageScope,
  ) {
    this.api = new EndatixApi(accessToken);
  }

  async ownsItem(item: ContentItem): Promise<boolean> {
    const read = await this.readItem(item);
    if (ApiResult.isSuccess(read)) return true;
    if (NOT_OWNED.has(ApiResult.getErrorType(read))) return false;
    throw new ContentItemReadError(item, ApiResult.getErrorMessage(read));
  }

  async canReadObject(blobName: string, canonicalUrl: string | null): Promise<boolean> {
    const item = contentItemOf(blobName);
    if (!item) return false;
    return (await this.ownsItem(item)) || this.scopeUses(canonicalUrl);
  }

  private readItem(item: ContentItem): ItemRead {
    const key = `${item.kind}:${item.id}`;
    const cached = this.reads.get(key);
    if (cached) return cached;
    const read =
      item.kind === "form" ? this.api.forms.get(item.id) : this.api.formTemplates.get(item.id);
    this.reads.set(key, read);
    return read;
  }

  private async scopeUses(canonicalUrl: string | null): Promise<boolean> {
    if (canonicalUrl === null) return false;
    this.scopeSources ??= this.loadScopeSources();
    return (await this.scopeSources).has(canonicalUrl);
  }

  private async loadScopeSources(): Promise<Set<string>> {
    const item = scopeItemOf(this.scope);
    if (!item || !(await this.ownsItem(item))) return new Set();
    const json = await this.definitionOf(item);
    return collectAuthoredContentSources(parseSurveyJson(json ?? undefined));
  }

  private async definitionOf(item: ContentItem): Promise<string | null | undefined> {
    if (item.kind === "template") {
      const template = await this.readItem(item);
      return ApiResult.isSuccess(template) && "jsonData" in template.data
        ? template.data.jsonData
        : null;
    }
    const definition = await this.api.forms.getActiveDefinition(item.id);
    return ApiResult.isSuccess(definition) ? definition.data?.jsonData : null;
  }
}

/** Content access for one Hub request, read with the caller's credential and memoized per item. */
export function createHubContentAccess(
  accessToken: string | undefined,
  scope: HubStorageScope = {},
): HubContentAccess {
  return new CallerContentAccess(accessToken, scope);
}
