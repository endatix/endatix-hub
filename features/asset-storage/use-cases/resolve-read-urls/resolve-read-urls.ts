import { Result } from "@/lib/result";
import { TelemetryLogger } from "@/features/telemetry";
import {
  assertAuthoredContentImage,
  assertHubObjectAccess,
  assertPublicObjectAccess,
  authorizeFormStorageAccess,
  createHubContentAccess,
  formAccessForbidden,
  loadAuthoredContentImages,
} from "@/features/form-access/server";
import type {
  HubContentAccess,
  HubStorageScope,
  FormStorageAccess,
  FormStorageGateInput,
} from "@/features/form-access/server";
import { appendStorageReadQuery } from "@/features/asset-storage/infrastructure/append-storage-read-query";
import { getActiveStorageProvider } from "@/features/asset-storage/storage-runtime";
import type { IStorageProvider } from "@/features/asset-storage/infrastructure/core/storage-provider.interface";
import {
  contentObjectKey,
  contentObjectOf,
  contentObjectUrl,
  parseStorageObjectUrl,
  type ParsedStorageObjectUrl,
} from "@/features/asset-storage/utils";
import type { ClientStorageConfig } from "@endatix/storage-core";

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
  /** The URL the signed query goes on. */
  signedBaseUrl: string;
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
 * Every content object also has to appear in the definition the gate selected.
 */
export async function resolvePublicReadUrls(
  input: PublicReadBatch,
): Promise<Result<ReadUrlsResponse>> {
  const withDefinition = readsContent(input);
  const accessResult = await authorizeFormStorageAccess(input.gate, {
    hubAccessToken: input.hubAccessToken,
    withDefinition,
  });
  if (Result.isError(accessResult)) {
    return accessResult;
  }

  const access = accessResult.value;
  if (!access.canViewFiles) {
    return formAccessForbidden("File view is not permitted");
  }

  return resolveAuthorizedReadBatch(input, access, withDefinition);
}

async function resolveAuthorizedReadBatch(
  input: PublicReadBatch,
  access: FormStorageAccess,
  withDefinition: boolean,
) {
  const accessForPaths = {
    ...access,
    submissionId: access.submissionId ?? input.gate.submissionId,
  };

  const assertAuthored = authoredContentCheck(input, access, withDefinition);
  return resolvePresignedReadUrls({
    urls: input.urls,
    clientConfig: input.clientConfig,
    assertObject: (parsed, url) =>
      assertPublicObjectAccess(parsed, accessForPaths, input.clientConfig) ??
      assertAuthored(parsed, url),
  });
}

/** Whether the storage signs reads at all: enabled, private, with a host. */
function signsReads(config: ClientStorageConfig): boolean {
  return config.isEnabled && config.isPrivate && Boolean(config.hostName);
}

/** The content object a link names, keyed so query strings and encoding variants match. */
function keyOfFor(config: ClientStorageConfig) {
  return (source: string) => contentObjectKey(source, config);
}

/** Whether the batch needs the selected definition: signed storage, and rich-text images or any content object. */
function readsContent(input: PublicReadBatch): boolean {
  if (!signsReads(input.clientConfig)) return false;
  return (
    input.richTextImages === true ||
    input.urls.some(
      (url) => parseStorageObjectUrl(url, input.clientConfig)?.containerType === "CONTENT",
    )
  );
}

/** Each content object, and each rich-text image, has to appear in the definition the gate selected. */
function authoredContentCheck(
  input: PublicReadBatch,
  access: FormStorageAccess,
  withDefinition: boolean,
): StorageObjectAccessAssert {
  if (!withDefinition) return () => null;
  const keyOf = keyOfFor(input.clientConfig);
  const images = loadAuthoredContentImages(access, keyOf);
  return (parsed, url) =>
    input.richTextImages || parsed.containerType === "CONTENT"
      ? assertAuthoredContentImage(images, keyOf(url))
      : null;
}

const contentNotAvailable = "Content object is not available";
const contentAccessUnchecked = "Content access could not be checked";

interface HubReadBatch {
  scope: HubStorageScope;
  accessToken?: string;
  urls: string[];
  clientConfig: ClientStorageConfig;
}

/**
 * Hub read-urls: authenticated session, per-object hub path rules, and for each content object a form
 * or template of the caller's tenant (see `createHubContentAccess`).
 */
export async function resolveHubReadUrls(
  input: HubReadBatch,
): Promise<Result<ReadUrlsResponse>> {
  const refused = await refusedContentObjects(input);
  return resolvePresignedReadUrls({
    urls: input.urls,
    clientConfig: input.clientConfig,
    assertObject: (parsed, url) =>
      assertHubObjectAccess(parsed, input.scope, input.clientConfig) ??
      refused.get(url) ??
      null,
  });
}

/** The content objects of a signable batch that pass the path rules but the caller may not read. */
async function refusedContentObjects(input: HubReadBatch): Promise<Map<string, string>> {
  const { clientConfig: config } = input;
  if (!signsReads(config)) return new Map();
  const keyOf = keyOfFor(config);
  const access = createHubContentAccess(input.accessToken, input.scope, keyOf);
  const checks = await Promise.all(
    input.urls.map(async (url) => {
      const object = parseStorageObjectUrl(url, config);
      if (object?.containerType !== "CONTENT") return null;
      if (assertHubObjectAccess(object, input.scope, config) !== null) return null;
      const refusal = await contentReadRefusal(access, object.blobName, keyOf(url));
      return refusal === null ? null : ([url, refusal] as const);
    }),
  );
  return new Map(checks.filter((check) => check !== null));
}

async function contentReadRefusal(
  access: HubContentAccess,
  blobName: string,
  objectKey: string | null,
): Promise<string | null> {
  try {
    return (await access.canReadObject(blobName, objectKey)) ? null : contentNotAvailable;
  } catch (error) {
    TelemetryLogger.error("Failed to check content access", error, { blobName }, "asset-storage.read-urls");
    return contentAccessUnchecked;
  }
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
  const parsed: ParsedReadUrl[] = [];
  const resolved: Record<string, ReadUrlResolvedEntry> = {};

  for (const url of input.urls) {
    const read = parsePrivateReadUrl(url, input);
    if ("error" in read) resolved[url] = read;
    else parsed.push(read);
  }

  return { parsed, resolved };
}

/** One requested URL: what to sign, or why it is refused. */
function parsePrivateReadUrl(
  url: string,
  { clientConfig, assertObject }: ResolvePresignedReadUrlsInput,
): ParsedReadUrl | { error: string } {
  const located = parseStorageObjectUrl(url, clientConfig);
  if (located === null) return { error: "URL does not match configured storage" };

  const accessError = assertObject(located, url);
  if (accessError !== null) return { error: accessError };

  const target = signingTarget(url, located, clientConfig);
  if (target === null) return { error: "URL does not match configured storage" };
  return { originalUrl: url, containerName: located.containerName, ...target };
}

/**
 * What to sign for a read: a content object by its decoded key on its canonical URL, so a query string or
 * encoding variant still loads; any other object as requested. Null for a content link that names no object.
 */
function signingTarget(
  url: string,
  located: ParsedStorageObjectUrl,
  config: ClientStorageConfig,
): Pick<ParsedReadUrl, "blobName" | "signedBaseUrl"> | null {
  if (located.containerType !== "CONTENT") return { blobName: located.blobName, signedBaseUrl: url };
  const object = contentObjectOf(url, config);
  return object === null ? null : { blobName: object.key, signedBaseUrl: contentObjectUrl(object, config) };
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
      url: appendStorageReadQuery(item.signedBaseUrl, query),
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
