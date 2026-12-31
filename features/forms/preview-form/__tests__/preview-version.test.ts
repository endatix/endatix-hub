import { describe, expect, it } from "vitest";
import type { Form } from "@/types";
import {
  previewSrc,
  previewSummaryOf,
  toPreviewVersion,
} from "../preview-version";

describe("toPreviewVersion", () => {
  it.each([
    ["live", "live"],
    ["draft", "draft"],
    ["other", "draft"],
    [undefined, "draft"],
    [["live", "live"], "draft"],
  ])("reads %s as %s", (value, expected) => {
    // Act and assert
    expect(toPreviewVersion(value)).toBe(expected);
  });
});

describe("previewSummaryOf", () => {
  it("leaves out the version a form never published has not got", () => {
    // Arrange
    const form = { isEnabled: false, activeNumber: null, publishedAt: null };

    // Act
    const summary = previewSummaryOf(form as unknown as Form);

    // Assert
    expect(summary.activeNumber).toBeUndefined();
    expect(summary.publishedAt).toBeUndefined();
    expect(summary.isEnabled).toBe(false);
  });
});

describe("previewSrc", () => {
  it("frames the preview page of the asked version", () => {
    // Act and assert
    expect(previewSrc("7", "live")).toBe("/share/7/preview?version=live");
  });
});
