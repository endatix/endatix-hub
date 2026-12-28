import { ApiResult } from "@/lib/endatix-api/shared/api-result";
import { Result } from "@/lib/result";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { updateFormSettingsAction } from "../update-form-settings.action";

const mocks = vi.hoisted(() => ({
  requireHubAccess: vi.fn(),
  update: vi.fn(),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/auth", () => ({ auth: vi.fn(async () => ({ accessToken: "t" })) }));
vi.mock("@/features/auth/authorization", () => ({
  authorization: vi.fn(async () => mocks),
}));
vi.mock("@/lib/endatix-api", () => ({
  EndatixApi: class {
    forms = { update: mocks.update };
  },
}));

describe("updateFormSettingsAction", () => {
  beforeEach(() => {
    mocks.update.mockResolvedValue(ApiResult.success(undefined));
  });

  it("never closes or opens the form, whatever the browser posts", async () => {
    // Arrange
    const posted = { folderId: "9", isEnabled: false };

    // Act
    const result = await updateFormSettingsAction("7", posted);

    // Assert
    expect(Result.isSuccess(result)).toBe(true);
    const sent = JSON.parse(JSON.stringify(mocks.update.mock.calls[0]));
    expect(sent).toEqual(["7", { folderId: "9" }]);
  });
  it("says why the API refused", async () => {
    // Arrange
    mocks.update.mockResolvedValue(
      ApiResult.validationError("The folder does not exist."),
    );

    // Act
    const result = await updateFormSettingsAction("7", { folderId: "9" });

    // Assert
    expect(Result.isError(result) && result.message).toBe(
      "The folder does not exist.",
    );
  });
});
