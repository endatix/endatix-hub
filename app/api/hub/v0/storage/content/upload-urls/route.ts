import type { Session } from "next-auth";
import { auth } from "@/auth";
import { authorization } from "@/features/auth";
import type { AuthorizationResult } from "@/features/auth/authorization/domain/authorization-result";
import { Permissions } from "@/features/auth/authorization/domain/permissions";
import {
  getContainerNames,
  type ContentItemType,
} from "@/features/asset-storage/server";
import { createHubContentAccess } from "@/features/form-access/server";
import { TelemetryLogger } from "@/features/telemetry";
import { requireActiveStorageProvider } from "@/features/asset-storage/storage-runtime";
import { generateUniqueFileName } from "@/features/asset-storage";
import { buildContentFolderPath } from "@/features/asset-storage/infrastructure/storage-utils";
import { Result } from "@/lib/result";
import { apiResponses } from "@/lib/utils/route-handlers";
import type { UploadUrlDescriptor } from "@/features/asset-storage/infrastructure/core";
import type {
  FileMetadata,
  ProcessedState,
} from "@/features/asset-storage/types";

interface ContentUploadUrlsRequest {
  itemId: string;
  itemType: ContentItemType;
  fileNames: string[];
  questionName?: string;
  fileTypes?: Record<string, string>;
  fileStates?: Record<string, ProcessedState>;
}

export type UploadUrlEntry = UploadUrlDescriptor | { error: string };

/** Server-provided metadata for the client to set on each blob upload. */
interface ContentUploadMetadata {
  userId: string;
  itemId: string;
  contentItemType: string;
  questionName: string;
}

interface ContentUploadUrlsResponse {
  uploads: Record<string, UploadUrlEntry>;
  uploadMetadata: ContentUploadMetadata;
}

const CONTENT_ITEM_TYPES: ReadonlySet<string> = new Set<ContentItemType>(["form", "template"]);

const EDIT_PERMISSION: Record<ContentItemType, string> = {
  form: Permissions.Forms.Edit,
  template: Permissions.Templates.Edit,
};

interface UploadItemCheck {
  session: Session | null;
  checkAllPermissions: (permissions: string[]) => Promise<AuthorizationResult<unknown>>;
  kind: ContentItemType;
  id: string;
}

function invalidRequestDetail(data: ContentUploadUrlsRequest): string | null {
  if (!data.itemId?.trim()) return "Item ID is required";
  if (!data.itemType) return "Item type is required";
  if (!CONTENT_ITEM_TYPES.has(data.itemType)) return "Item type must be form or template";
  if (!Array.isArray(data.fileNames) || data.fileNames.length === 0) {
    return "File names are required";
  }
  return null;
}

/** The response that refuses the upload, or null when the caller may edit an item their tenant owns. */
async function itemRefusal(check: UploadItemCheck): Promise<Response | null> {
  const { kind, id } = check;
  const allowed = await check.checkAllPermissions([EDIT_PERMISSION[kind]]);
  if (!allowed.success) return apiResponses.forbidden({ detail: "Forbidden" });
  try {
    const owned = await createHubContentAccess(check.session?.accessToken).ownsItem({ kind, id });
    // Any item outside the signed-in tenant answers as missing.
    return owned ? null : apiResponses.notFound({ detail: "Item not found" });
  } catch (error) {
    TelemetryLogger.error("Failed to check the upload item", error, { kind, id }, "asset-storage.upload");
    return apiResponses.badGateway({ detail: "Item could not be checked" });
  }
}

export async function POST(request: Request): Promise<Response> {
  const session = await auth();
  const { requireHubAccess, checkAllPermissions } = await authorization(session);
  await requireHubAccess();

  let data: ContentUploadUrlsRequest;
  try {
    data = await request.json();
  } catch {
    return apiResponses.badRequest({ detail: "Invalid JSON body" });
  }

  const invalid = invalidRequestDetail(data);
  if (invalid) {
    return apiResponses.badRequest({ detail: invalid });
  }

  const { itemType, fileNames, questionName, fileTypes, fileStates } = data;
  const itemId = data.itemId.trim();

  const folderPathResult = buildContentFolderPath(itemType, itemId);
  if (Result.isError(folderPathResult)) {
    return apiResponses.badRequest({
      detail: folderPathResult.message ?? "Invalid item",
    });
  }

  const refusal = await itemRefusal({ session, checkAllPermissions, kind: itemType, id: itemId });
  if (refusal) return refusal;

  const containerNames = getContainerNames();
  const containerName = containerNames.CONTENT;
  const folderPath = folderPathResult.value;
  const uploads: Record<string, UploadUrlEntry> = {};

  for (const fileName of fileNames) {
    const uniqueFileNameResult = generateUniqueFileName(fileName);
    if (Result.isError(uniqueFileNameResult)) {
      uploads[fileName] = { error: uniqueFileNameResult.message };
      continue;
    }

    try {
      const contentType = fileTypes?.[fileName] ?? "application/octet-stream";
      const fileState = fileStates?.[fileName];
      const blobUploadFileMetadata: FileMetadata = {
        kind: "content",
        uploadedBy: session!.user?.id ?? "",
        itemId,
        contentItemType: itemType,
        displayName: fileName,
        contentType,
        questionName: questionName ?? "",
      };
      if (fileState !== undefined) {
        blobUploadFileMetadata.fileState = fileState;
      }

      const descriptor = await requireActiveStorageProvider().generateUploadUrl(
        {
          containerName,
          folderPath,
          fileName: uniqueFileNameResult.value,
          blobUploadFileMetadata,
        },
      );
      uploads[fileName] = descriptor;
    } catch (error) {
      uploads[fileName] = {
        error: error instanceof Error ? error.message : "Unknown error",
      };
    }
  }

  const uploadMetadata: ContentUploadMetadata = {
    userId: session!.user?.id ?? "",
    itemId,
    contentItemType: itemType,
    questionName: questionName ?? "",
  };

  const body: ContentUploadUrlsResponse = { uploads, uploadMetadata };
  return Response.json(body);
}
