import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, renderHook } from "@testing-library/react";
import React from "react";
import { AssetStorageClientProvider } from "@/features/asset-storage/client";
import { useStorageUpload } from "@/features/asset-storage/use-cases/upload-user-files/use-storage-upload.hook";
import { ClearFilesEvent, DownloadFileEvent, SurveyModel } from "survey-core";

const storageConfig = {
  isEnabled: true,
  isPrivate: true,
  hostName: "test.blob.core.windows.net",
  protocol: "https" as const,
  containerNames: { USER_FILES: "user-files", CONTENT: "content" },
  imageConfig: { isResizeEnabled: false, defaultResizeWidth: 800 },
};

function Wrapper({ children }: { children: React.ReactNode }) {
  return (
    <AssetStorageClientProvider config={storageConfig}>
      {children}
    </AssetStorageClientProvider>
  );
}

function renderWithThrowingRuntime() {
  return renderHook(
    () =>
      useStorageUpload({
        formId: "form-1",
        surveyModel: null,
        getReadRuntime: () => {
          throw new Error("runtime unavailable");
        },
      }),
    { wrapper: Wrapper },
  );
}

describe("useStorageUpload when the read runtime throws", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
  });

  it("reports a clear error without deleting", async () => {
    const callback = vi.fn();
    const options = {
      value: [
        { name: "a.jpg", content: "https://test.blob.core.windows.net/a" },
      ],
      callback,
      question: { storeDataAsText: false },
    } as unknown as ClearFilesEvent;
    const { result } = renderWithThrowingRuntime();

    await act(async () => {
      await result.current.deleteFiles({} as SurveyModel, options);
    });

    expect(global.fetch).not.toHaveBeenCalled();
    expect(callback).toHaveBeenCalledExactlyOnceWith("error");
  });

  it("reports a download error without fetching the file", async () => {
    const callback = vi.fn();
    const options = {
      content: "https://test.blob.core.windows.net/user-files/a.pdf",
      fileValue: { name: "a.pdf", type: "application/pdf" },
      callback,
    } as unknown as DownloadFileEvent;
    const { result } = renderWithThrowingRuntime();
    const model = {
      onUploadFiles: { add: vi.fn(), remove: vi.fn() },
      onClearFiles: { add: vi.fn(), remove: vi.fn() },
      onDownloadFile: { add: vi.fn(), remove: vi.fn() },
    } as unknown as SurveyModel;
    result.current.registerUploadHandlers(model);
    const onDownloadFile = vi.mocked(model.onDownloadFile.add).mock.calls[0][0];

    await act(async () => {
      await onDownloadFile(model, options);
    });

    expect(global.fetch).not.toHaveBeenCalled();
    expect(callback).toHaveBeenCalledExactlyOnceWith("error");
  });
});
