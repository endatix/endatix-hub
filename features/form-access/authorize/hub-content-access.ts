import type { Form, FormTemplate } from "@/types";
import { ApiResult, EndatixApi } from "@/lib/endatix-api";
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
export function contentItemOf(blobName: string): ContentItem | null {
  const match = CONTENT_ITEM_KEY.exec(blobName);
  if (!match) return null;
  return { kind: match[1] === "f" ? "form" : "template", id: match[2] };
}

function scopeItemOf(scope: HubStorageScope): ContentItem | null {
  if (scope.formId) return { kind: "form", id: scope.formId };
  if (scope.templateId) return { kind: "template", id: scope.templateId };
  return null;
}

/** Content access for one Hub request, read with the caller's credential and memoized per item. */
export interface HubContentAccess {
  /** Whether the caller's tenant owns the item; a missing and a foreign item answer the same. */
  ownsItem(item: ContentItem): Promise<boolean>;
  /**
   * Whether the caller may read the content object: its item is the caller's own, or the request's own
   * scope item uses it (a copy from a template or form that is gone, or one the caller cannot open).
   */
  canReadObject(blobName: string, canonicalUrl: string | null): Promise<boolean>;
}

export function createHubContentAccess(
  accessToken: string | undefined,
  scope: HubStorageScope = {},
): HubContentAccess {
  const api = new EndatixApi(accessToken);
  const reads = new Map<string, Promise<ApiResult<Form | FormTemplate>>>();
  let scopeSources: Promise<Set<string>> | undefined;

  const readItem = (item: ContentItem): Promise<ApiResult<Form | FormTemplate>> => {
    const key = `${item.kind}:${item.id}`;
    const cached = reads.get(key);
    if (cached) return cached;
    const read =
      item.kind === "form" ? api.forms.get(item.id) : api.formTemplates.get(item.id);
    reads.set(key, read);
    return read;
  };

  const ownsItem = async (item: ContentItem) => ApiResult.isSuccess(await readItem(item));

  const definitionOf = async (item: ContentItem): Promise<string | null | undefined> => {
    if (item.kind === "template") {
      const template = await readItem(item);
      return ApiResult.isSuccess(template) && "jsonData" in template.data
        ? template.data.jsonData
        : null;
    }
    const definition = await api.forms.getActiveDefinition(item.id);
    return ApiResult.isSuccess(definition) ? definition.data?.jsonData : null;
  };

  const loadScopeSources = async (): Promise<Set<string>> => {
    const item = scopeItemOf(scope);
    if (!item || !(await ownsItem(item))) return new Set();
    const json = await definitionOf(item);
    return collectAuthoredContentSources(parseSurveyJson(json ?? undefined));
  };

  const scopeUses = (canonicalUrl: string | null) => {
    if (canonicalUrl === null) return Promise.resolve(false);
    scopeSources ??= loadScopeSources();
    return scopeSources.then((sources) => sources.has(canonicalUrl));
  };

  return {
    ownsItem,
    async canReadObject(blobName, canonicalUrl) {
      const item = contentItemOf(blobName);
      if (!item) return false;
      return (await ownsItem(item)) || scopeUses(canonicalUrl);
    },
  };
}
