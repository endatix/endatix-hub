import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { submissionQueue } from "../submission-queue/submission-queue";
import { useRecordOpen } from "../submission-queue/use-record-open.hook";

vi.mock("../submission-queue/submission-queue", () => ({
  submissionQueue: { enqueueOpen: vi.fn() },
}));

describe("useRecordOpen", () => {
  const enqueueOpen = submissionQueue.enqueueOpen as ReturnType<typeof vi.fn>;

  beforeEach(() => enqueueOpen.mockClear());

  it("queues the open once per page view, however often the page re-renders", () => {
    const onOpened = vi.fn();
    const { rerender } = renderHook(
      ({ token }) =>
        useRecordOpen({
          formId: "1",
          urlToken: token,
          isReady: true,
          onOpened,
        }),
      { initialProps: { token: "t" as string | undefined } },
    );
    rerender({ token: "t" });
    rerender({ token: undefined });

    expect(enqueueOpen).toHaveBeenCalledTimes(1);
    expect(enqueueOpen).toHaveBeenCalledWith({
      formId: "1",
      urlToken: "t",
      onOpened,
    });
  });

  it("records no open for an edit link, which the API refuses for lacking submit", () => {
    // Arrange & Act
    renderHook(() =>
      useRecordOpen({
        formId: "1",
        urlToken: "42.4102444800.rw.signature",
        isReady: true,
        onOpened: vi.fn(),
      }),
    );

    // Assert
    expect(enqueueOpen).not.toHaveBeenCalled();
  });

  it("records the open for a share link with the submit permission", () => {
    // Arrange & Act
    renderHook(() =>
      useRecordOpen({
        formId: "1",
        urlToken: "42.4102444800.s.signature",
        isReady: true,
        onOpened: vi.fn(),
      }),
    );

    // Assert
    expect(enqueueOpen).toHaveBeenCalledTimes(1);
  });

  it("waits until the survey shows", () => {
    const { rerender } = renderHook(
      ({ isReady }) =>
        useRecordOpen({
          formId: "1",
          urlToken: undefined,
          isReady,
          onOpened: vi.fn(),
        }),
      { initialProps: { isReady: false } },
    );
    expect(enqueueOpen).not.toHaveBeenCalled();

    rerender({ isReady: true });
    expect(enqueueOpen).toHaveBeenCalledTimes(1);
  });
});
