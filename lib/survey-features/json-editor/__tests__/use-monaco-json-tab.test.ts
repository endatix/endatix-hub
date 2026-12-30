// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { SurveyCreatorModel } from "survey-creator-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { stubResizeObserver } from "@/test/stubs/resize-observer";
import { useMonacoJsonTab } from "../use-monaco-json-tab.hook";

vi.mock("@/lib/monaco/load-monaco", () => ({
  loadedMonaco: () => undefined,
  loadMonaco: () => new Promise(() => {}),
  warmMonaco: () => () => {},
}));

beforeEach(stubResizeObserver);

describe("useMonacoJsonTab", () => {
  it("reports that the author cancelled the wait for the JSON tab", () => {
    // Arrange
    const onCancel = vi.fn();
    const creator = new SurveyCreatorModel();
    const { result } = renderHook(() =>
      useMonacoJsonTab(null, { onLoadFailed: vi.fn(), onCancel }),
    );
    result.current.bindMonacoTab(creator);
    act(() => void creator.switchTab("json"));

    // Act
    act(() => result.current.jsonTabLoading.onCancel());

    // Assert
    expect(onCancel).toHaveBeenCalledOnce();
    expect(result.current.jsonTabLoading.visible).toBe(false);
  });
});
