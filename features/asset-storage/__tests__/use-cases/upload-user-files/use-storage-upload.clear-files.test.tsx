import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, renderHook } from "@testing-library/react";
import React from "react";
import { AssetStorageClientProvider } from "@/features/asset-storage/client";
import { useStorageUpload } from "@/features/asset-storage/use-cases/upload-user-files/use-storage-upload.hook";
import { ClearFilesEvent, SurveyModel } from "survey-core";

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

describe("useStorageUpload deleteFiles", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
  });

  it("reports an error without deleting when the read runtime throws", async () => {
    const callback = vi.fn();
    const options = {
      value: [
        { name: "a.jpg", content: "https://test.blob.core.windows.net/a" },
      ],
      callback,
      question: { storeDataAsText: false },
    } as unknown as ClearFilesEvent;
    const { result } = renderHook(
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

    await act(async () => {
      await result.current.deleteFiles({} as SurveyModel, options);
    });

    expect(global.fetch).not.toHaveBeenCalled();
    expect(callback).toHaveBeenCalledExactlyOnceWith("error");
  });
});
