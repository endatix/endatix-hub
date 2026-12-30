import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiResult } from "@/lib/endatix-api";
import { Result } from "@/lib/result";
import { changeHubGuideAction } from "../change-hub-guide.action";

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

describe("changeHubGuideAction", () => {
  beforeEach(() => {
    updateHubGuide.mockReset();
    checkPermission.mockReset().mockResolvedValue({ success: true });
  });

  it.each([
    { seenEdition: 0 },
    { checklistDismissed: true },
    { checklistDismissed: false },
    { seenEdition: 2, checklistDismissed: true },
  ])("sends only %j, for someone with access to the Hub", async (change) => {
    // Arrange
    updateHubGuide.mockResolvedValue(ApiResult.success(undefined));

    // Act
    const result = await changeHubGuideAction(change);

    // Assert
    expect(Result.isSuccess(result)).toBe(true);
    expect(checkPermission).toHaveBeenCalledWith("access.apps.hub");
    expect(updateHubGuide).toHaveBeenCalledWith(change);
  });

  it("answers an error without the permission, and does not redirect", async () => {
    // Arrange
    checkPermission.mockResolvedValue({ success: false });

    // Act
    const result = await changeHubGuideAction({ seenEdition: 1 });

    // Assert
    expect(Result.isError(result)).toBe(true);
    expect(updateHubGuide).not.toHaveBeenCalled();
  });

  it.each([
    { seenEdition: -1 },
    { seenEdition: 1.5 },
    { seenEdition: Number.NaN },
    { checklistDismissed: "yes" },
  ])("refuses %j", async (change) => {
    // Act
    const result = await changeHubGuideAction(
      change as Parameters<typeof changeHubGuideAction>[0],
    );

    // Assert
    expect(Result.isError(result)).toBe(true);
    expect(updateHubGuide).not.toHaveBeenCalled();
  });
});
