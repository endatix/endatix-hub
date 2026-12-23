import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/hub/v0/hub-guide/route";
import {
  authorization,
  AuthorizationResult,
  Permissions,
} from "@/features/auth/authorization";
import { readHubGuide } from "@/features/hub-guide/read-hub-guide.server";

const SESSION = { accessToken: "token" };
vi.mock("@/auth", () => ({ auth: async () => SESSION }));
vi.mock("@/features/auth/authorization", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/auth/authorization")>()),
  authorization: vi.fn(),
}));
vi.mock("@/features/hub-guide/read-hub-guide.server", () => ({
  readHubGuide: vi.fn(),
}));

const checkPermission = vi.fn();

describe("GET /api/hub/v0/hub-guide", () => {
  beforeEach(() => {
    checkPermission.mockResolvedValue(AuthorizationResult.success());
    vi.mocked(authorization).mockResolvedValue({ checkPermission } as never);
  });

  it("refuses someone without Hub access, and nothing keeps that", async () => {
    // Arrange
    checkPermission.mockResolvedValue(AuthorizationResult.forbidden("No."));

    // Act
    const response = await GET();

    // Assert
    expect(response.status).toBe(403);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(checkPermission).toHaveBeenCalledWith(Permissions.Access.Hub);
    expect(readHubGuide).not.toHaveBeenCalled();
  });

  it("answers the signed-in person's guide, and nothing keeps it", async () => {
    // Arrange
    const guide = {
      seenEdition: 0,
      canEditForms: true,
      checklist: null,
      canGetStarted: true,
    };
    vi.mocked(readHubGuide).mockResolvedValue(guide);

    // Act
    const response = await GET();

    // Assert
    expect(readHubGuide).toHaveBeenCalledWith(SESSION);
    expect(await response.json()).toEqual(guide);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });
});
