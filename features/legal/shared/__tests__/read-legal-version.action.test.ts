import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiResult } from "@/lib/endatix-api/shared/api-result";
import { Result } from "@/lib/result";
import { readLegalVersionAction } from "../read-legal-version.action";
import { requireLegalAdmin } from "../require-legal-admin.server";

vi.mock("../require-legal-admin.server", () => ({
  requireLegalAdmin: vi.fn(),
}));

const getVersion = vi.fn();

describe("reading one published version", () => {
  beforeEach(() => {
    vi.mocked(requireLegalAdmin).mockResolvedValue(
      Result.success({ legal: { getVersion } as never, userId: "7" }),
    );
  });

  it("answers with the version and its text", async () => {
    // Arrange
    getVersion.mockResolvedValue(ApiResult.success({ markdown: "Published" }));

    // Act
    const result = await readLegalVersionAction("terms", 2);

    // Assert
    expect(getVersion).toHaveBeenCalledExactlyOnceWith("terms", 2);
    expect(result).toEqual(Result.success({ markdown: "Published" }));
  });

  it.each([0, -1, 1.5, Number.NaN])(
    "does not ask the API for version %s",
    async (number) => {
      // Act
      const result = await readLegalVersionAction("terms", number);

      // Assert
      expect(Result.isError(result)).toBe(true);
      expect(getVersion).not.toHaveBeenCalled();
    },
  );
});
