import { Result } from "@/lib/result";
import {
  assertHubObjectAccess,
  assertPublicObjectAccess,
  authorizeFormStorageAccess,
  formAccessForbidden,
} from "@/features/form-access/server";
import type {
  HubStorageScope,
  FormStorageAccess,
  FormStorageGateInput,
} from "@/features/form-access/server";
import { appendStorageReadQuery } from "@/features/asset-storage/infrastructure/append-storage-read-query";
import { getActiveStorageProvider } from "@/features/asset-storage/storage-runtime";
import type { IStorageProvider } from "@/features/asset-storage/infrastructure/core/storage-provider.interface";
import {
  canonicalContentImage,
  parseStorageObjectUrl,
  type ParsedStorageObjectUrl,
} from "@/features/asset-storage/utils";
import type { ClientStorageConfig } from "@endatix/storage-core";
import { collectRichTextImageSources } from "./rich-text-image-sources";
import { getActiveFormDefinition } from "@/services/api";
import { parseSurveyJson } from "@/lib/survey-js";
import { TelemetryLogger } from "@/features/telemetry";

/** A provider-signed read URL, when its grant expires (ISO 8601), and the lifetime it was signed with. */
export type SignedReadUrlEntry = {
  url: string;
  expiresOn: string;
  expiresInSeconds: number;
};

/** A public storage URL: unsigned, so it carries no grant to cache. */
export type UnsignedReadUrlEntry = { url: string };

export type ReadUrlResolvedEntry =
  | SignedReadUrlEntry
  | UnsignedReadUrlEntry
  | { error: string };

export interface ReadUrlsResponse {
  resolved: Record<string, ReadUrlResolvedEntry>;
}

interface ParsedReadUrl {
  originalUrl: string;
  containerName: string;
  blobName: string;
}

type StorageObjectAccessAssert = (
  parsed: ParsedStorageObjectUrl,
  originalUrl: string,
) => string | null;

interface ResolvePresignedReadUrlsInput {
  urls: string[];
  clientConfig: ClientStorageConfig;
  assertObject: StorageObjectAccessAssert;
}

interface PrivateReadUrlParseResult {
  parsed: ParsedReadUrl[];
  resolved: Record<string, ReadUrlResolvedEntry>;
}

interface PublicReadBatch {
  richTextImages?: true;
  gate: FormStorageGateInput;
  hubAccessToken?: string;
  urls: string[];
  clientConfig: ClientStorageConfig;
}

/**
 * Public form read-urls: form-access gate, per-object path checks, then provider presign.
 * A `richTextImages` batch also requires each image to appear in the form definition.
 */
export async function resolvePublicReadUrls(
  input: PublicReadBatch,
): Promise<Result<ReadUrlsResponse>> {
  const accessResult = await authorizeFormStorageAccess(input.gate, {
    hubAccessToken: input.hubAccessToken,
  });
  if (Result.isError(accessResult)) {
    return accessResult;
  }

  const access = accessResult.value;
  if (!access.canViewFiles) {
    return formAccessForbidden("File view is not permitted");
  }

  return resolveAuthorizedReadBatch(input, access);
}

async function resolveAuthorizedReadBatch(
  input: PublicReadBatch,
  access: FormStorageAccess,
) {
  const accessForPaths = {
    ...access,
    submissionId: access.submissionId ?? input.gate.submissionId,
  };

  const sources = input.richTextImages
    ? await loadRichTextSources(access)
    : undefined;
  return resolvePresignedReadUrls({
    urls: input.urls,
    clientConfig: input.clientConfig,
    assertObject: (parsed, url) =>
      assertPublicObjectAccess(parsed, accessForPaths, input.clientConfig) ??
      assertReferencedImage(sources, url, input.clientConfig),
  });
}

type DefinitionSources = Set<string> | typeof definitionLoadFailed;
const definitionLoadFailed = "Form definition could not be loaded";

function assertReferencedImage(
  sources: DefinitionSources | undefined,
  url: string,
  config: ClientStorageConfig,
) {
  if (!sources) return null;
  if (sources === definitionLoadFailed) return definitionLoadFailed;
  return canonicalContentImage(url, config) && sources.has(url)
    ? null
    : "Image is not in the form definition";
}

type DefinitionAccess = Pick<FormStorageAccess, "formId" | "definitionJson">;

/** The gate's definition snapshot, or the active one; `null` when it is empty. Throws when it is not a JSON object. */
async function loadDefinition(access: DefinitionAccess): Promise<object | null> {
  const json =
    access.definitionJson === undefined
      ? (await getActiveFormDefinition(access.formId, true)).jsonData
      : access.definitionJson;
  if (!json) return null;
  const definition = parseSurveyJson(json);
  if (definition === null) throw new Error("Form definition is not a JSON object");
  return definition;
}

async function loadRichTextSources(
  access: DefinitionAccess,
): Promise<DefinitionSources> {
  try {
    return collectRichTextImageSources(await loadDefinition(access));
  } catch (error) {
    TelemetryLogger.error(
      "Failed to load the form definition for rich-text images",
      error,
      { formId: access.formId },
      "asset-storage.read-urls",
    );
    return definitionLoadFailed;
  }
}

/**
 * Hub read-urls: authenticated session + per-object hub path rules.
 */
export async function resolveHubReadUrls(input: {
  scope: HubStorageScope;
  urls: string[];
  clientConfig: ClientStorageConfig;
}): Promise<Result<ReadUrlsResponse>> {
  return resolvePresignedReadUrls({
    urls: input.urls,
    clientConfig: input.clientConfig,
    assertObject: (parsed) =>
      assertHubObjectAccess(parsed, input.scope, input.clientConfig),
  });
}

async function resolvePresignedReadUrls(
  input: ResolvePresignedReadUrlsInput,
): Promise<Result<ReadUrlsResponse>> {
  const { urls, clientConfig, assertObject } = input;

  const configResult = validateReadUrlConfig(clientConfig);
  if (Result.isError(configResult)) {
    return configResult;
  }

  if (!clientConfig.isPrivate) {
    return Result.success(createPublicReadUrlsResponse(urls));
  }

  const parsedResult = parsePrivateReadUrls({
    urls,
    clientConfig,
    assertObject,
  });
  const signedUrls = await resolvePrivateReadUrls(
    parsedResult.parsed,
    getActiveStorageProvider(),
  );

  return Result.success({
    resolved: {
      ...parsedResult.resolved,
      ...signedUrls,
    },
  });
}

function validateReadUrlConfig(
  clientConfig: ClientStorageConfig,
): Result<void> {
  if (!clientConfig.isEnabled) {
    return Result.validationError("Storage is not enabled");
  }

  if (!clientConfig.hostName) {
    return Result.validationError(
      "read-urls requires storage hostname configuration (Azure or S3)",
    );
  }

  return Result.success(undefined);
}

function createPublicReadUrlsResponse(urls: string[]): ReadUrlsResponse {
  const resolved: Record<string, ReadUrlResolvedEntry> = {};
  for (const url of urls) {
    resolved[url] = { url };
  }

  return { resolved };
}

function parsePrivateReadUrls(
  input: ResolvePresignedReadUrlsInput,
): PrivateReadUrlParseResult {
  const { urls, clientConfig, assertObject } = input;
  const parsed: ParsedReadUrl[] = [];
  const resolved: Record<string, ReadUrlResolvedEntry> = {};

  for (const url of urls) {
    const located = parseStorageObjectUrl(url, clientConfig);
    if (located === null) {
      resolved[url] = { error: "URL does not match configured storage" };
      continue;
    }

    const accessError = assertObject(located, url);
    if (accessError !== null) {
      resolved[url] = { error: accessError };
      continue;
    }

    parsed.push({
      originalUrl: url,
      containerName: located.containerName,
      blobName: located.blobName,
    });
  }

  return { parsed, resolved };
}

async function resolvePrivateReadUrls(
  parsed: ParsedReadUrl[],
  provider: IStorageProvider | null,
): Promise<Record<string, ReadUrlResolvedEntry>> {
  const resolved: Record<string, ReadUrlResolvedEntry> = {};

  if (provider === null || !provider.isEnabled()) {
    for (const item of parsed) {
      resolved[item.originalUrl] = {
        error: "Failed to generate read token: Storage is not enabled",
      };
    }
    return resolved;
  }

  for (const item of parsed) {
    resolved[item.originalUrl] = await resolvePrivateReadUrl(provider, item);
  }

  return resolved;
}

async function resolvePrivateReadUrl(
  provider: IStorageProvider,
  item: ParsedReadUrl,
): Promise<ReadUrlResolvedEntry> {
  try {
    const { query, expiresOn, expiresInSeconds } =
      await provider.generateReadTokenQuery(item.containerName, item.blobName);

    return {
      url: appendStorageReadQuery(item.originalUrl, query),
      expiresOn: expiresOn.toISOString(),
      expiresInSeconds,
    };
  } catch (error) {
    return {
      error: `Failed to generate read token: ${getReadTokenErrorMessage(error)}`,
    };
  }
}

function getReadTokenErrorMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : "Failed to generate read token";
}
