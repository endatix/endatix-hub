import { expect, it, vi } from "vitest";
import { ApiResult } from "@/lib/endatix-api";
import { SubmissionQueue } from "../submission-queue/submission-queue";

const { save, open } = vi.hoisted(() => ({ save: vi.fn(), open: vi.fn() }));
vi.mock("../submit-public-form", () => ({ submitPublicForm: save }));
vi.mock("../open-public-form", () => ({ openPublicForm: open }));
vi.mock("@/features/analytics/posthog/client", () => ({ captureException: vi.fn() }));

it("reports the response a save created after the open failed", async () => {
  // Arrange
  open.mockResolvedValue(ApiResult.rateLimitError("Too many requests"));
  save.mockResolvedValue(ApiResult.success({ submissionId: "7" }));
  const queue = new SubmissionQueue();
  const onOpened = vi.fn();
  const onSaved = vi.fn();

  // Act
  queue.enqueueOpen({ formId: "1", onOpened });
  queue.enqueue({ formId: "1", data: { jsonData: "{}" }, onSaved });

  // Assert
  await vi.waitFor(() => expect(onSaved).toHaveBeenCalledWith({ submissionId: "7" }));
  expect(onOpened).not.toHaveBeenCalled();
});
