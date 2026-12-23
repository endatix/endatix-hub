import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiResult } from "@/lib/endatix-api";
import { Result } from "@/lib/result";
import { recordSeenEditionAction } from "../record-seen-edition.action";

const updateHubGuide = vi.hoisted(() => vi.fn());
const checkPermission = vi.hoisted(() => vi.fn());

vi.mock("@/auth", () => ({ auth: async () => ({ accessToken: "token" }) }));
vi.mock("@/lib/endatix-api", async (original) => ({
  ...(await original<object>()),
  EndatixApi: class {
    myAccount = { updateHubGuide };
  },
}));
vi.mock("@/features/auth/authorization", () => ({
  authorization: async () => ({ checkPermission }),
  Permissions: { Access: { Hub: "access.apps.hub" } },
}));

describe("recordSeenEditionAction", () => {
  beforeEach(() => {
    updateHubGuide.mockReset();
    checkPermission.mockReset().mockResolvedValue({ success: true });
  });

  it("records 0 like any other edition, for someone with access to the Hub", async () => {
    // Arrange
    updateHubGuide.mockResolvedValue(ApiResult.success(undefined));

    // Act
    const result = await recordSeenEditionAction(0);

    // Assert
    expect(Result.isSuccess(result)).toBe(true);
    expect(checkPermission).toHaveBeenCalledWith("access.apps.hub");
    expect(updateHubGuide).toHaveBeenCalledWith({ seenEdition: 0 });
  });

  it("answers an error without the permission, and does not redirect", async () => {
    // Arrange
    checkPermission.mockResolvedValue({ success: false });

    // Act
    const result = await recordSeenEditionAction(1);

    // Assert
    expect(Result.isError(result)).toBe(true);
    expect(updateHubGuide).not.toHaveBeenCalled();
  });

  it.each([-1, 1.5, Number.NaN])("refuses %s", async (edition) => {
    // Act
    const result = await recordSeenEditionAction(edition);

    // Assert
    expect(Result.isError(result)).toBe(true);
    expect(updateHubGuide).not.toHaveBeenCalled();
  });
});
