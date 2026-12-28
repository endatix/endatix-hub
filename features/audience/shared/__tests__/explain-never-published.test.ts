import { describe, expect, it, vi } from "vitest";
import type { EndatixApi } from "@/lib/endatix-api/endatix-api";
import { ApiResult } from "@/lib/endatix-api/shared/api-result";
import { explainNeverPublished } from "../explain-never-published";

const refused = ApiResult.notFoundError<string>("Form not found.");

const apiWith = (form: unknown) => {
  const get = vi.fn().mockResolvedValue(form);
  return { api: { forms: { get } } as unknown as EndatixApi, get };
};

describe("explainNeverPublished", () => {
  it("says to publish first when the form was never published", async () => {
    // Arrange
    const { api } = apiWith(
      ApiResult.success({ id: "7", isEnabled: true, publishedAt: null }),
    );

    // Act
    const answer = await explainNeverPublished(api, "7", refused);

    // Assert
    expect(ApiResult.isError(answer) && answer.error.message).toBe(
      "This form is not published yet. Publish it first, then you can test it.",
    );
  });

  it.each([
    [
      "was published",
      ApiResult.success({
        isEnabled: true,
        publishedAt: "2026-12-20T10:00:00Z",
      }),
    ],
    ["is also off", ApiResult.success({ isEnabled: false, publishedAt: null })],
    [
      "comes from an older API",
      ApiResult.success({ id: "7", isEnabled: true }),
    ],
    ["cannot be read", ApiResult.networkError("Down")],
  ])("keeps the API's answer when the form %s", async (_, form) => {
    // Arrange
    const { api } = apiWith(form);

    // Act & Assert
    expect(await explainNeverPublished(api, "7", refused)).toBe(refused);
  });

  it.each([
    ["an opened test", ApiResult.success("opened")],
    ["another refusal", ApiResult.validationError<string>("Too many people.")],
  ])("does not read the form after %s", async (_, given) => {
    // Arrange
    const { api, get } = apiWith(ApiResult.success({ publishedAt: null }));

    // Act
    const answer = await explainNeverPublished(api, "7", given);

    // Assert
    expect(answer).toBe(given);
    expect(get).not.toHaveBeenCalled();
  });
});
