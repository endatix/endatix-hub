import { Result } from "@/lib/result";
import { v4 as uuidv4 } from "uuid";
import type { ClientStorageConfig } from "./infrastructure/core";
import type { ContainerType } from "./types";
import {
  parseUserFilePath,
  type UserFilePathParts,
} from "./infrastructure/storage-utils";

const QUERY_STRING_START_CHAR = "?";
const QUERY_STRING_SEPARATOR = "&";
const FORWARD_SLASH_CHAR = "/";

export interface ParsedStorageObjectUrl {
  containerType: ContainerType;
  containerName: string;
  blobName: string;
  hostName: string;
  isPrivate: boolean;
}

const FILE_EXTENSION_REQUIRED =
  "File extension is required. Please provide a valid file.";

/**
 * Generates a unique file name by appending a UUID to the file name.
 * @param fileName - The name of the file to generate a unique name for.
 * @returns A Result containing the unique file name or a validation error.
 */
function generateUniqueFileName(fileName: string): Result<string> {
  if (!fileName) {
    return Result.validationError("File name is required");
  }

  const uuid = uuidv4();
  const fileNameParts = fileName.split(".");
  const fileExtension =
    fileNameParts.length > 1 ? fileNameParts.pop() : undefined;

  if (!fileExtension) {
    return Result.validationError(FILE_EXTENSION_REQUIRED);
  }

  return Result.success(`${uuid}.${fileExtension}`);
}

/**
 * Extracts the last segment from a URL path.
 * @param blobName - The URL path to extract the last segment from.
 * @returns The last segment of the URL path.
 */
function getLastSegmentFromUrlPath(blobName: string): string {
  if (!blobName) {
    return "";
  }

  const segments = blobName.split("/").filter(Boolean);
  if (segments.length === 0) {
    return blobName;
  }

  return segments.at(-1) ?? "";
}

function isStorageHostUrl(
  url: string,
  storageHostName: string | undefined,
): boolean {
  if (!url || url.startsWith("data:") || !storageHostName) {
    return false;
  }

  try {
    return new URL(url).host.toLowerCase() === storageHostName.toLowerCase();
  } catch {
    return false;
  }
}

function getStorageContainerUrl(
  containerName: string,
  storageConfig: ClientStorageConfig,
): string {
  return `${storageConfig.protocol}://${storageConfig.hostName}/${containerName}`;
}

function resolveContainerType(
  containerName: string,
  storageConfig: ClientStorageConfig,
): ContainerType | null {
  if (containerName === storageConfig.containerNames.USER_FILES.toLowerCase()) {
    return "USER_FILES";
  }

  if (containerName === storageConfig.containerNames.CONTENT.toLowerCase()) {
    return "CONTENT";
  }

  return null;
}

/**
 * Parses path-style storage URLs: `https://host/{container}/{blobKey...}`.
 */
function parseStorageObjectUrl(
  url: string,
  storageConfig: ClientStorageConfig | null,
): ParsedStorageObjectUrl | null {
  if (!url || url.startsWith("data:") || storageConfig === null) {
    return null;
  }

  try {
    const urlObj = new URL(url);
    const requestHost = urlObj.host.toLowerCase();

    if (storageConfig.hostName.toLowerCase() !== requestHost) {
      return null;
    }

    const pathParts = urlObj.pathname
      .split(FORWARD_SLASH_CHAR)
      .filter((part) => part.length > 0);
    if (pathParts.length < 2) return null;

    const containerName = pathParts[0].toLowerCase();
    const containerType = resolveContainerType(containerName, storageConfig);
    if (containerType === null) return null;

    return {
      containerType,
      containerName,
      hostName: requestHost,
      isPrivate: storageConfig.isPrivate,
      blobName: pathParts.slice(1).join(FORWARD_SLASH_CHAR),
    };
  } catch {
    return null;
  }
}

/** Canonical content references use the configured origin and the exact provider object path. */
function canonicalContentImage(
  source: string,
  config: ClientStorageConfig,
): string | null {
  const object = parseStorageObjectUrl(source, config);
  if (object?.containerType !== "CONTENT") return null;
  const canonical = `${getStorageContainerUrl(object.containerName, config)}/${object.blobName}`;
  return source === canonical ? canonical : null;
}

function decodedSegment(segment: string): string | null {
  try {
    const decoded = decodeURIComponent(segment);
    return decoded === "." || decoded === ".." || /[/\\]/.test(decoded) ? null : decoded;
  } catch {
    return null;
  }
}

/** A content object a link names: its container and its percent-decoded key. */
interface ContentObject {
  containerName: string;
  key: string;
}

/**
 * The content object a link names, or null. A query string, a fragment and encoding variants name the same
 * object; a segment that decodes to a path separator or a dot segment names none.
 */
function contentObjectOf(
  source: string,
  config: ClientStorageConfig | null,
): ContentObject | null {
  const object = parseStorageObjectUrl(source, config);
  if (object?.containerType !== "CONTENT") return null;
  const segments = object.blobName.split(FORWARD_SLASH_CHAR).map((segment) => decodedSegment(segment));
  if (segments.some((segment) => segment === null)) return null;
  return { containerName: object.containerName, key: segments.join(FORWARD_SLASH_CHAR) };
}

/** The content object a link names, as `{container}/{key}` (see {@link contentObjectOf}), or null. */
function contentObjectKey(
  source: string,
  config: ClientStorageConfig | null,
): string | null {
  const object = contentObjectOf(source, config);
  return object === null ? null : `${object.containerName}/${object.key}`;
}

/** RFC 3986 encoding of one key segment, as storage providers sign it. */
function encodeKeySegment(segment: string): string {
  return encodeURIComponent(segment).replace(
    /[!'()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

/** The object's canonical URL: the configured container URL and the encoded key, with no query string. */
function contentObjectUrl(object: ContentObject, config: ClientStorageConfig): string {
  const path = object.key.split(FORWARD_SLASH_CHAR).map((segment) => encodeKeySegment(segment));
  return `${getStorageContainerUrl(object.containerName, config)}/${path.join(FORWARD_SLASH_CHAR)}`;
}

/**
 * Resolves the container information for a given URL.
 * @param url - The URL to resolve
 * @param storageConfig - The storage configuration
 * @returns The container information if the URL matches a known container, null otherwise
 */
function resolveContainerFromUrl(
  url: string,
  storageConfig: ClientStorageConfig | null,
): ParsedStorageObjectUrl | null {
  return parseStorageObjectUrl(url, storageConfig);
}

/**
 * Identifies the submission file behind a stored file-question URL, so the Hub can
 * ask for fresh view data by (formId, submissionId, fileName).
 * Returns null for inline data, other hosts, the content container, or presigned URLs.
 */
function parseSubmissionFileUrl(
  url: string,
  storageConfig: ClientStorageConfig | null,
): UserFilePathParts | null {
  if (!isCanonicalStorageObjectUrl(url)) {
    return null;
  }

  const parsed = parseStorageObjectUrl(url, storageConfig);
  if (parsed?.containerType !== "USER_FILES") {
    return null;
  }

  return parseUserFilePath(parsed.blobName);
}

/* Small helper function to check if a URL is from a specific container */
function isUrlFromContainer(
  url: string,
  containerName: string,
  storageConfig: ClientStorageConfig | null,
): boolean {
  if (!containerName) return false;

  const resolvedContainer = parseStorageObjectUrl(url, storageConfig);
  return resolvedContainer?.containerName === containerName.toLowerCase();
}

/**
 * Canonical blob URLs stored in submission JSON have no query string.
 * Presigned GET URLs always include SAS / signature query parameters.
 */
function isCanonicalStorageObjectUrl(url: string): boolean {
  if (!url || url.startsWith("data:")) {
    return false;
  }

  try {
    return new URL(url).search.length === 0;
  } catch {
    return false;
  }
}

/**
 * Enhances a URL with a SAS token, safely merging query parameters.
 * This function is idempotent to avoid adding the same token twice.
 * @param url - The base URL
 * @param token - The SAS token (optionally starting with ?)
 * @returns The enhanced URL
 */
function enhanceUrlWithToken(
  url: string,
  token: string | null | undefined,
): string {
  if (!token || !url) return url;

  const cleanToken = token.startsWith("?") ? token.slice(1) : token;

  const urlParts = url.split(QUERY_STRING_START_CHAR);

  if (urlParts.length === 1) {
    return `${url}${QUERY_STRING_START_CHAR}${cleanToken}`;
  }

  const queryString = urlParts[1];
  if (queryString.includes(cleanToken)) {
    console.debug("Token already present, returning original URL", urlParts[0]);
    return url;
  }

  return `${url}${QUERY_STRING_SEPARATOR}${cleanToken}`;
}

/**
 * Escapes all regex special characters in a string to make it safe for use in RegExp.
 * This prevents regex injection attacks by treating the input as a literal string.
 * @param value - The string to escape
 * @returns The escaped string safe for use in RegExp constructor
 */
function escapeRegex(value: string): string {
  // Use String.raw to avoid backslash escaping issues
  // Build pattern by concatenating parts to avoid ${} template literal interpretation
  const part1 = String.raw`.*+?^$`;
  const part2 = String.raw`{}()|`;
  const part3 = String.raw`[\]\\`;
  const regexPattern = `[${part1}${part2}${part3}]`;
  const regex = new RegExp(regexPattern, "g");
  return value.replaceAll(regex, String.raw`\$&`);
}

/**
 * Safely extracts all storage URLs from a string using regex.
 * This is much faster than JSON.parse + recursive walk for large strings.
 * @param content - The string to scan (JSON or otherwise)
 * @param hostName - The storage host name to match (will be escaped for regex safety)
 * @returns An array of unique storage URLs
 */
function extractStorageUrls(
  content: string | null | undefined,
  hostName: string,
): string[] {
  if (!content || !hostName) return [];

  // Escape hostName to prevent regex injection attacks
  const escapedHostName = escapeRegex(hostName);

  // Matches http(s)://{hostName}/{container}/{blob...} (RustFS often uses http on LAN)
  const regex = new RegExp(
    String.raw`https?://${escapedHostName}/[^"\s?]+`,
    "g",
  );
  const matches: string[] = [];
  let match: RegExpExecArray | null;

  // Loop through all matches using exec()
  while ((match = regex.exec(content)) !== null) {
    matches.push(match[0]);
  }

  if (matches.length === 0) return [];
  return [...new Set(matches)];
}

export type { ContentObject };

export {
  FILE_EXTENSION_REQUIRED,
  canonicalContentImage,
  contentObjectKey,
  contentObjectOf,
  contentObjectUrl,
  enhanceUrlWithToken,
  escapeRegex,
  extractStorageUrls,
  generateUniqueFileName,
  getStorageContainerUrl,
  getLastSegmentFromUrlPath,
  isCanonicalStorageObjectUrl,
  isStorageHostUrl,
  isUrlFromContainer,
  parseStorageObjectUrl,
  parseSubmissionFileUrl,
  resolveContainerFromUrl,
};
