/** Failure reasons the asset-storage upload path writes for authors
 * (`upload-errors.ts` descriptions, `generateUniqueFileName` validation in `features/asset-storage/utils.ts`).
 * Anything else may carry provider or server text, so it is not shown. */
const SAFE_REASONS = [
  "You must be authenticated to upload files. Please sign in and try again.",
  "Upload was rejected. The presigned URL may have expired or is invalid.",
  "File was rejected by security scan. Please check the file and try again.",
  "File extension is required. Please provide a valid file.",
];

/** The known-safe reason inside an upload error, if any. */
export function uploadFailureReason(error: unknown) {
  if (!(error instanceof Error)) return undefined;
  return SAFE_REASONS.find(reason => error.message.includes(reason));
}
