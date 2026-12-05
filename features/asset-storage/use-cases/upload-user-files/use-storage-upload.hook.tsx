"use client";

import { useCallback, useMemo } from "react";
import { ClearFilesEvent, DownloadFileEvent, SurveyModel } from "survey-core";
import type { StorageReadRuntime } from "../../infrastructure/storage-read-runtime";
import { pickStorageDeleteEndpoint } from "../../infrastructure/storage-api-policy";
import { buildPublicStorageGateBody } from "../../infrastructure/storage-read-request";
import { useAssetStorage } from "../../ui/asset-storage.context";
import { createUserUpload } from "../upload/upload-handler.factory";

function toClearedFileEntries(
  files: Array<{ content: string }>,
): Array<{ content: string }> {
  return files.map((file) => ({ content: file.content }));
}

type DeleteResult = { fileUrl: string; result: string; error?: string };

type DeleteResponseBody = {
  detail?: string;
  error?: string;
  title?: string;
  results?: DeleteResult[];
};

interface ClearFilesTarget {
  formId: string;
  getSubmissionId?: () => string | undefined;
  getReadRuntime: () => StorageReadRuntime | null;
}

function pickFilesToClear(
  options: ClearFilesEvent,
): Array<{ content: string }> {
  return options.fileName
    ? options.value.filter((file: File) => file.name === options.fileName)
    : options.value;
}

function describeDeleteFailure(
  response: Response,
  body: DeleteResponseBody,
): string {
  return body.detail ?? body.error ?? body.title ?? `HTTP ${response.status}`;
}

function reportDeleteResults(
  options: ClearFilesEvent,
  results: DeleteResult[] | null | undefined,
): void {
  const all = results ?? [];
  const succeeded = all.filter((result) => result.result === "success");
  const failed = all.filter((result) => result.result !== "success");
  failed.forEach((result) =>
    console.error(`Failed to delete file ${result.fileUrl}:`, result.error),
  );
  if (succeeded.length > 0) {
    const entries = succeeded.map((result) => ({ content: result.fileUrl }));
    options.callback("success", entries);
  }

  if (failed.length > 0) {
    const errors = failed.map((result) => result.error || "Unknown error");
    options.callback("error", errors.join("; "));
  }
}

function buildDeleteRequestBody(
  fileUrls: string[],
  runtime: StorageReadRuntime | null,
  target: ClearFilesTarget,
): string {
  const submissionId = target.getSubmissionId?.();
  return JSON.stringify({
    ...buildPublicStorageGateBody(
      { formId: target.formId, submissionId },
      runtime,
    ),
    fileUrls,
  });
}

async function sendDelete(
  filesToDelete: Array<{ content: string }>,
  runtime: StorageReadRuntime | null,
  target: ClearFilesTarget,
): Promise<{ response: Response; body: DeleteResponseBody }> {
  const fileUrls = filesToDelete.map((file) => file.content);
  console.debug(`Deleting ${fileUrls.length} files:`, fileUrls);

  const policyName = runtime?.policyName ?? "public";
  const response = await fetch(pickStorageDeleteEndpoint(policyName), {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: buildDeleteRequestBody(fileUrls, runtime, target),
  });
  return { response, body: (await response.json()) as DeleteResponseBody };
}

/**
 * Hub submission edit detaches files in the model only, so Discard can restore
 * the URLs; blobs are not deleted until a dedicated save/purge flow exists.
 * Every other policy deletes the blobs through the storage delete endpoint.
 */
async function deleteStoredFiles(
  options: ClearFilesEvent,
  filesToDelete: Array<{ content: string }>,
  target: ClearFilesTarget,
): Promise<void> {
  const runtime = target.getReadRuntime();
  if (runtime?.policyName === "hub") {
    options.callback("success", toClearedFileEntries(filesToDelete));
    return;
  }

  const { response, body } = await sendDelete(filesToDelete, runtime, target);
  if (!response.ok) {
    console.error("Delete API error:", describeDeleteFailure(response, body));
    return options.callback("error");
  }

  reportDeleteResults(options, body.results);
}

async function clearFiles(options: ClearFilesEvent, target: ClearFilesTarget) {
  if (options.question?.storeDataAsText) {
    return options.callback("success");
  }

  if (!options.value || options.value.length === 0) {
    return options.callback("success");
  }

  const filesToDelete = pickFilesToClear(options);

  if (filesToDelete.length === 0) {
    console.error(`File with name ${options.fileName} is not found`);
    return options.callback("error");
  }

  return deleteStoredFiles(options, filesToDelete, target);
}

/**
 * Survey `onClearFiles` handler. Kept outside the hook: the React Compiler
 * cannot compile conditionals inside a try/catch.
 */
async function clearSurveyFiles(
  options: ClearFilesEvent,
  target: ClearFilesTarget,
) {
  try {
    return await clearFiles(options, target);
  } catch (error) {
    console.error("Error in deleteFiles:", error);
    options.callback("error");
  }
}

interface UseStorageUploadProps {
  formId: string;
  surveyModel: SurveyModel | null;
  getSubmissionId?: () => string | undefined;
  onSubmissionIdChange?: (newSubmissionId: string) => void;
  getReadRuntime: () => StorageReadRuntime | null;
}

/**
 * Hook to upload files to storage.
 * Uses upload-handler factory for SAS/resize URLs and upload flow.
 */
export function useStorageUpload({
  formId,
  getSubmissionId,
  onSubmissionIdChange,
  surveyModel,
  getReadRuntime,
}: UseStorageUploadProps) {
  const { config: storageConfig, enqueuePrivateReadUrls } = useAssetStorage();

  const onUploadFiles = useMemo(() => {
    return createUserUpload({
      formId,
      getSubmissionId,
      getReadRuntime,
      surveyModel,
      onSubmissionIdChange,
      isResizeEnabled: Boolean(storageConfig?.imageConfig?.isResizeEnabled),
    });
  }, [
    formId,
    getSubmissionId,
    surveyModel,
    onSubmissionIdChange,
    getReadRuntime,
    storageConfig?.imageConfig?.isResizeEnabled,
  ]);

  const onClearFiles = useCallback(
    (_: SurveyModel, options: ClearFilesEvent) =>
      clearSurveyFiles(options, { formId, getSubmissionId, getReadRuntime }),
    [formId, getSubmissionId, getReadRuntime],
  );

  const onDownloadFile = useCallback(
    async (_: SurveyModel, options: DownloadFileEvent) => {
      let url = options.content;

      if (storageConfig?.isPrivate) {
        try {
          const batch = await enqueuePrivateReadUrls(
            [options.content],
            getReadRuntime(),
          );
          const presigned = batch.get(options.content);

          if (!presigned) {
            console.error("Failed to resolve read URL for download");
            options.callback("error");
            return;
          }

          url = presigned;
        } catch (error) {
          console.error("Error getting read token:", error);
          options.callback("error");
          return;
        }
      }

      fetch(url)
        .then((response) => response.blob())
        .then((blob) => {
          const file = new File([blob], options.fileValue.name, {
            type: options.fileValue.type,
          });
          const reader = new FileReader();
          reader.onload = (e) => {
            options.callback("success", e?.target?.result ?? "");
          };
          reader.readAsDataURL(file);
        })
        .catch((error) => {
          console.error("Error: ", error);
          options.callback("error");
        });
    },
    [storageConfig, getReadRuntime, enqueuePrivateReadUrls],
  );

  const registerUploadHandlers = useCallback(
    (model: SurveyModel) => {
      model.onUploadFiles.add(onUploadFiles);
      model.onClearFiles.add(onClearFiles);
      model.onDownloadFile.add(onDownloadFile);

      return () => {
        model.onUploadFiles.remove(onUploadFiles);
        model.onClearFiles.remove(onClearFiles);
        model.onDownloadFile.remove(onDownloadFile);
      };
    },
    [onUploadFiles, onClearFiles, onDownloadFile],
  );

  return {
    registerUploadHandlers,
    uploadFiles: onUploadFiles,
    deleteFiles: onClearFiles,
  };
}
