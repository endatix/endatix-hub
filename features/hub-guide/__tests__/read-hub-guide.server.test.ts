import type { Session } from "next-auth";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiResult } from "@/lib/endatix-api";
import { readHubGuide } from "../read-hub-guide.server";

const getHubGuide = vi.hoisted(() => vi.fn());
const checkPermission = vi.hoisted(() => vi.fn());

vi.mock("@/lib/endatix-api", async (original) => ({
  ...(await original<object>()),
  EndatixApi: class {
    myAccount = { getHubGuide };
  },
}));
vi.mock("@/features/auth/authorization", () => ({
  authorization: async () => ({ checkPermission }),
  Permissions: { Forms: { Edit: "forms.edit" } },
}));

const SESSION = { accessToken: "token" } as Session;

describe("readHubGuide", () => {
  beforeEach(() => {
    getHubGuide.mockReset();
    checkPermission.mockReset().mockResolvedValue({ success: true });
  });

  it.each([0, 3, null])("keeps a recorded edition of %s", async (edition) => {
    // Arrange
    getHubGuide.mockResolvedValue(ApiResult.success({ seenEdition: edition }));

    // Act
    const guide = await readHubGuide(SESSION);

    // Assert
    expect(guide).toEqual({ seenEdition: edition, canEditForms: true });
  });

  it("knows someone who cannot edit forms", async () => {
    // Arrange
    getHubGuide.mockResolvedValue(ApiResult.success({ seenEdition: 0 }));
    checkPermission.mockResolvedValue({ success: false });

    // Act
    const guide = await readHubGuide(SESSION);

    // Assert
    expect(guide?.canEditForms).toBe(false);
    expect(checkPermission).toHaveBeenCalledWith("forms.edit");
  });

  it.each([
    ["a session without a record", ApiResult.success(null)],
    ["an older API", ApiResult.notFoundError("Not found")],
    ["an API that cannot be reached", ApiResult.networkError("offline")],
  ])("shows nothing for %s", async (_who, answer) => {
    // Arrange
    getHubGuide.mockResolvedValue(answer);

    // Act
    const guide = await readHubGuide(SESSION);

    // Assert
    expect(guide).toBeNull();
  });

  it("does not ask the API without a signed-in person", async () => {
    // Act
    const guide = await readHubGuide(null);

    // Assert
    expect(guide).toBeNull();
    expect(getHubGuide).not.toHaveBeenCalled();
  });
});
