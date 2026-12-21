import type { Form, FormTemplate } from "@/types";
import { ApiErrorType, ApiResult, EndatixApi } from "@/lib/endatix-api";
import type { FormDefinitionDto } from "@/lib/endatix-api/definitions/types";
import { parseSurveyJson } from "@/lib/survey-js";
import type { HubStorageScope } from "../types";
import {
  authoredContentKeys,
  type ContentObjectKeyOf,
} from "../assert-path/assert-authored-content-image";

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

/** The request's own items: its template and its form, when given. */
function scopeItemsOf(scope: HubStorageScope): ContentItem[] {
  const items: ContentItem[] = [];
  if (scope.templateId) items.push({ kind: "template", id: scope.templateId });
  if (scope.formId) items.push({ kind: "form", id: scope.formId });
  return items;
}

/** The read's JSON document, null when absent or not the caller's; throws when the API gives no answer. */
function documentOf<T>(
  result: ApiResult<T> | null,
  item: ContentItem,
  pick: (data: T) => string | null | undefined,
): unknown {
  if (result === null) return null;
  if (ApiResult.isSuccess(result)) return parseSurveyJson(pick(result.data) ?? undefined);
  if (NOT_OWNED.has(ApiResult.getErrorType(result))) return null;
  throw new ContentItemReadError(item, ApiResult.getErrorMessage(result));
}

const jsonData = (data: { jsonData?: string | null }) => data.jsonData;
const themeModel = (data: { themeModel?: string | null }) => data.themeModel;

/** What one Hub request may do with content objects. */
export interface HubContentAccess {
  /**
   * Whether the caller's tenant owns the item; any item outside it answers as missing.
   * Rejects with {@link ContentItemReadError} when the API gives no answer.
   */
  ownsItem(item: ContentItem): Promise<boolean>;
  /**
   * Whether the caller may read the content object: its item is the caller's own, or one of the
   * request's own items (also the caller's) references it, such as a copy from a template or form
   * that is gone. `objectKey` is the requested link's key, null when it names no content object.
   */
  canReadObject(blobName: string, objectKey: string | null): Promise<boolean>;
}

class CallerContentAccess implements HubContentAccess {
  private readonly api: EndatixApi;
  private readonly forms = new Map<string, Promise<ApiResult<Form>>>();
  private readonly templates = new Map<string, Promise<ApiResult<FormTemplate>>>();
  private scopeKeys?: Promise<Set<string>>;

  constructor(
    accessToken: string | undefined,
    private readonly scope: HubStorageScope,
    private readonly keyOf: ContentObjectKeyOf,
  ) {
    this.api = new EndatixApi(accessToken);
  }

  async ownsItem(item: ContentItem): Promise<boolean> {
    const read = await this.readItem(item);
    if (ApiResult.isSuccess(read)) return true;
    if (NOT_OWNED.has(ApiResult.getErrorType(read))) return false;
    throw new ContentItemReadError(item, ApiResult.getErrorMessage(read));
  }

  async canReadObject(blobName: string, objectKey: string | null): Promise<boolean> {
    const item = contentItemOf(blobName);
    if (!item) return false;
    return (await this.ownsItem(item)) || this.scopeUses(objectKey);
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

  private async scopeUses(objectKey: string | null): Promise<boolean> {
    if (objectKey === null) return false;
    this.scopeKeys ??= this.loadScopeKeys();
    return (await this.scopeKeys).has(objectKey);
  }

  private async loadScopeKeys(): Promise<Set<string>> {
    const documents = await Promise.all(
      scopeItemsOf(this.scope).map(async (item) =>
        (await this.ownsItem(item)) ? this.documentsOf(item) : [],
      ),
    );
    return authoredContentKeys(documents.flat(), this.keyOf);
  }

  /** The item's authored documents, read with the caller's credential; throws when the API gives no answer. */
  private async documentsOf(item: ContentItem): Promise<unknown[]> {
    if (item.kind === "template") {
      return [documentOf(await this.readTemplate(item.id), item, jsonData)];
    }
    const form = await this.readForm(item.id);
    return ApiResult.isSuccess(form) ? this.formDocuments(item, form.data) : [];
  }

  /** The active definition, the scope submission's definition (each with its theme model), the theme and the draft. */
  private async formDocuments(item: ContentItem, { activeDefinitionId, themeId }: Form): Promise<unknown[]> {
    const [definition, submitted, theme, draft] = await Promise.all([
      activeDefinitionId ? this.api.definitions.get(item.id, activeDefinitionId) : null,
      this.submittedDefinition(item.id),
      themeId ? this.api.themes.get(themeId) : null,
      this.api.forms.drafts.get(item.id),
    ]);
    const definitions = [definition, submitted].flatMap((read) => [
      documentOf(read, item, jsonData),
      documentOf(read, item, themeModel),
    ]);
    return [...definitions, documentOf(theme, item, jsonData), documentOf(draft, item, jsonData)];
  }

  /** The definition snapshot the scope's submission was taken on, when the scope names one. */
  private async submittedDefinition(formId: string): Promise<ApiResult<FormDefinitionDto> | null> {
    const { submissionId } = this.scope;
    if (!submissionId) return null;
    const submission = await this.api.submissions.get(formId, submissionId);
    if (!ApiResult.isSuccess(submission)) return submission;
    return this.api.definitions.get(formId, String(submission.data.formDefinitionId));
  }
}

/** Content access for one Hub request, read with the caller's credential and memoized per item. */
export function createHubContentAccess(
  accessToken: string | undefined,
  scope: HubStorageScope = {},
  keyOf: ContentObjectKeyOf = () => null,
): HubContentAccess {
  return new CallerContentAccess(accessToken, scope, keyOf);
}
