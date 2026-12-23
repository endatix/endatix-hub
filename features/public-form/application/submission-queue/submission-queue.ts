import { captureException } from "@/features/analytics/posthog/client";
import { SubmissionData } from "@/features/submissions/types";
import { ApiResult } from "@/lib/endatix-api";
import { openPublicForm } from "../open-public-form";
import { submitPublicForm } from "../submit-public-form";
import { endOfFailure, type ResponsePage } from "../response-end";
import type { SubmissionOperationResult } from "../submit-form-operation";

interface QueueItem {
  formId: string;
  data: SubmissionData;
  urlToken?: string;
  page?: ResponsePage;
}

/** The respondent's open: it runs before any save queued after it, so they don't both create. */
interface OpenItem {
  formId: string;
  urlToken?: string;
  page: ResponsePage;
}

interface QueueJob {
  formId: string;
  failure: string;
  holdsAnswers: boolean;
  page?: ResponsePage;
  run: () => Promise<SubmissionOperationResult>;
}

export class SubmissionQueue {
  private queue: QueueJob[] = [];
  private isProcessing = false;
  private processingResolvers: Array<() => void> = [];

  private notifyIfNotProcessing(): void {
    if (!this.isProcessing) {
      const resolvers = this.processingResolvers.splice(0);
      for (const resolve of resolvers) {
        resolve();
      }
    }
  }

  private async processQueue() {
    if (this.isProcessing || this.queue.length === 0) {
      return;
    }

    this.isProcessing = true;
    try {
      const job = this.queue.shift();
      if (!job) {
        return;
      }

      const result = await job.run();
      if (this.endResponse(job, result)) {
        return;
      }

      if (ApiResult.isError(result)) {
        captureException(job.failure, {
          form_id: job.formId,
          error_type: result.error.type,
          error_code: result.error.errorCode ?? "unknown",
        });
      } else {
        job.page?.onSaved(result.data);
      }
    } catch {
      captureException("Error processing partial submission", {
        error_type: "submission_queue_processing_error",
        queue_length: this.queue.length,
      });
    } finally {
      this.isProcessing = false;
      if (this.queue.length > 0) {
        void this.processQueue();
      } else {
        this.notifyIfNotProcessing();
      }
    }
  }

  /** The page takes over: the saves still waiting are for the same response. */
  private endResponse(job: QueueJob, result: SubmissionOperationResult) {
    const end = endOfFailure(result);
    if (!end || !job.page?.onEnded) {
      return false;
    }

    const hasUnsavedAnswers =
      job.holdsAnswers || this.queue.some((waiting) => waiting.holdsAnswers);
    this.clear();
    job.page.onEnded(end, hasUnsavedAnswers);
    return true;
  }

  public enqueue(item: QueueItem): void {
    if (!item.formId || !item.data) {
      captureException("Submission queue invalid item error", {
        error_type: "invalid_queue_item",
        has_form_id: !!item.formId,
        has_data: !!item.data,
      });
      return;
    }

    this.queue.push({
      formId: item.formId,
      failure: "Partial submission failed",
      holdsAnswers: true,
      page: item.page,
      run: () =>
        submitPublicForm(
          item.formId,
          item.data,
          item.urlToken,
          item.page?.getShown(),
        ),
    });
    void this.processQueue();
  }

  public enqueueOpen(item: OpenItem): void {
    this.queue.push({
      formId: item.formId,
      failure: "Open submission failed",
      holdsAnswers: false,
      page: item.page,
      run: () =>
        openPublicForm(item.formId, item.urlToken, item.page.getShown()),
    });
    void this.processQueue();
  }

  public clear(): void {
    this.queue = [];
  }

  public waitWhileProcessing(): Promise<void> {
    if (!this.isProcessing) {
      return Promise.resolve();
    }

    return new Promise((resolve) => {
      this.processingResolvers.push(resolve);
    });
  }

  public get processing(): boolean {
    return this.isProcessing;
  }

  public get queueLength(): number {
    return this.queue.length;
  }
}

export const submissionQueue = new SubmissionQueue();
