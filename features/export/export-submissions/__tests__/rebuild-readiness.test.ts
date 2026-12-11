import { describe, expect, it } from "vitest";
import { ApiResult } from "@/lib/endatix-api/shared/api-result";
import { Result } from "@/lib/result";
import { REBUILD_RUNNING_MESSAGE } from "../../export-error-message";
import { blockedByRebuild, rebuildBlock } from "../rebuild-readiness";

describe("rebuildBlock", () => {
  it("lets a complete form, or an API without rebuild state, export", () => {
    expect(rebuildBlock(undefined)).toBeNull();
    expect(rebuildBlock({ state: "complete" })).toBeNull();
  });

  it("asks to follow a running rebuild", () => {
    expect(rebuildBlock({ state: "running" })).toBe(REBUILD_RUNNING_MESSAGE);
  });

  it("names the missing rows and the support reference of an incomplete rebuild", () => {
    // Arrange & Act
    const message = rebuildBlock({
      state: "incomplete",
      failed: 2,
      traceId: "trace-9",
    });

    // Assert
    expect(message).toContain("2 submissions are missing");
    expect(message).toContain("Support reference: trace-9.");
  });

  it("says one missing submission in the singular", () => {
    expect(rebuildBlock({ state: "incomplete", failed: 1 })).toContain(
      "1 submission is missing",
    );
  });

  it("omits the counts and reference the API did not give", () => {
    expect(rebuildBlock({ state: "incomplete" })).not.toMatch(
      /missing|Support reference/,
    );
  });
});

describe("blockedByRebuild", () => {
  const locales = Result.success(["default"]);
  const response = (rebuild: Parameters<typeof rebuildBlock>[0]) =>
    ApiResult.success({ formId: "1", locales: ["default"], rebuild });

  it("keeps the locales when the rows are whole", () => {
    expect(blockedByRebuild(response({ state: "complete" }), locales)).toBe(
      locales,
    );
  });

  it("turns an incomplete rebuild into an error", () => {
    // Arrange & Act
    const result = blockedByRebuild(response({ state: "incomplete" }), locales);

    // Assert
    expect(Result.isError(result)).toBe(true);
  });

  it("keeps an API error as it is", () => {
    // Arrange
    const failed = Result.error<string[]>("Form schema not found");

    // Act & Assert
    expect(blockedByRebuild(ApiResult.validationError("nope"), failed)).toBe(
      failed,
    );
  });
});
