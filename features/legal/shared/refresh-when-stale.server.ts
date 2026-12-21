import { refresh } from "next/cache";
import type {
  Error as ResultError,
  Result as ResultType,
} from "@/lib/result/result";
import { isTermsStale, staleOr } from "./terms-result";

/**
 * Maps a failed Terms call like `staleOr`, and on a stale version refreshes the
 * page from the action, so the client needs no router to show the current one.
 */
export function refreshWhenStale(
  error: ResultError,
  message: string,
): ResultType<void> {
  const failed = staleOr<void>(error, message);
  if (isTermsStale(failed)) refresh();
  return failed;
}
