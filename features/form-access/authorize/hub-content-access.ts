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

/** One read per key: the first caller's promise is shared, so concurrent checks reuse it. */
function memoized<T>(reads: Map<string, Promise<T>>, key: string, read: () => Promise<T>): Promise<T> {
  let pending = reads.get(key);
  if (!pending) {
    pending = read();
    reads.set(key, pending);
  }
  return pending;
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


class CallerContentAccess implements HubContentAccess {
  private readonly api: EndatixApi;
  private readonly forms = new Map<string, Promise<ApiResult<Form>>>();
  private readonly templates = new Map<string, Promise<ApiResult<FormTemplate>>>();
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

  private readItem(item: ContentItem): Promise<ApiResult<Form | FormTemplate>> {
    return item.kind === "form" ? this.readForm(item.id) : this.readTemplate(item.id);
  }

  private readForm(id: string): Promise<ApiResult<Form>> {
    return memoized(this.forms, id, () => this.api.forms.get(id));
  }

  private readTemplate(id: string): Promise<ApiResult<FormTemplate>> {
    return memoized(this.templates, id, () => this.api.formTemplates.get(id));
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

  /** The scope item's definition (authenticated, so a closed form reads too); throws when the API gives no answer. */
  private async definitionOf(item: ContentItem): Promise<string | null | undefined> {
    if (item.kind === "template") {
      const template = await this.readTemplate(item.id);
      return ApiResult.isSuccess(template) ? template.data.jsonData : null;
    }
    const form = await this.readForm(item.id);
    const definitionId = ApiResult.isSuccess(form) ? form.data.activeDefinitionId : undefined;
    if (!definitionId) return null;
    const definition = await this.api.definitions.get(item.id, definitionId);
    if (ApiResult.isSuccess(definition)) return definition.data.jsonData;
    if (NOT_OWNED.has(ApiResult.getErrorType(definition))) return null;
    throw new ContentItemReadError(item, ApiResult.getErrorMessage(definition));
  }
}

/** Content access for one Hub request, read with the caller's credential and memoized per item. */
export function createHubContentAccess(
  accessToken: string | undefined,
  scope: HubStorageScope = {},
): HubContentAccess {
  return new CallerContentAccess(accessToken, scope);
}
