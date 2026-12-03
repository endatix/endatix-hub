import type { FileMetadata } from "../../types";

export interface FileOptions {
  fileName: string;
  containerName: string;
  folderPath?: string;
  blobUploadFileMetadata?: FileMetadata;
}

export interface FolderOptions {
  containerName: string;
  formId: string;
  submissionId: string;
}

export interface BlobPropertiesResult {
  sizeInBytes: number;
  contentType?: string;
  metadata?: Record<string, string>;
}

export interface BulkReadUrlsOptions extends Omit<FileOptions, "fileName"> {
  resourceType: "file" | "directory" | "container";
  resourceNames?: string[];
  expiresInMinutes?: number;
}

/** Presigned upload URL plus headers and object key for client-side `fetch` PUT. */
/** A signed read query for one object, the moment the provider signed it to expire, and its nominal lifetime. */
export interface ReadTokenQuery {
  query: string;
  expiresOn: Date;
  expiresInSeconds: number;
}

export interface UploadUrlDescriptor {
  url: string;
  headers: Record<string, string>;
  key: string;
}

/** Minimal list entry shape shared by Azure and S3 listing. */
export interface StorageListBlobItem {
  name: string;
  properties: { contentLength?: number; contentType?: string };
  metadata?: Record<string, string>;
}
