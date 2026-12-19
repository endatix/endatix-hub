import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockAuth,
  mockRequireHubAccess,
  mockCheckAllPermissions,
  mockOwnsItem,
  mockCreateAccess,
  mockGenerateUploadUrl,
} = vi.hoisted(() => ({
    mockAuth: vi.fn(),
    mockCheckAllPermissions: vi.fn(),
    mockRequireHubAccess: vi.fn(),
    mockOwnsItem: vi.fn(),
    mockCreateAccess: vi.fn(),
    mockGenerateUploadUrl: vi.fn(),
  }));

vi.mock("@/auth", () => ({ auth: mockAuth }));
vi.mock("@/features/auth", () => ({
  authorization: vi.fn().mockResolvedValue({
    requireHubAccess: mockRequireHubAccess,
    checkAllPermissions: mockCheckAllPermissions,
  }),
}));
vi.mock("@/features/form-access/server", () => ({
  createHubContentAccess: mockCreateAccess,
}));
vi.mock("@/features/asset-storage/storage-runtime", () => ({
  requireActiveStorageProvider: () => ({ generateUploadUrl: mockGenerateUploadUrl }),
}));
vi.mock("@/features/telemetry", () => ({ TelemetryLogger: { error: vi.fn() } }));
vi.mock("@/features/asset-storage/server", () => ({
  getContainerNames: () => ({ CONTENT: "content", USER_FILES: "user-files" }),
}));

import { AuthorizationResult } from "@/features/auth/authorization/domain/authorization-result";
import { Permissions } from "@/features/auth/authorization/domain/permissions";
import { POST } from "../route";

const request = (body: unknown) =>
  new Request("http://localhost/api/hub/v0/storage/content/upload-urls", {
    method: "POST",
    body: JSON.stringify(body),
  });

const body = (itemType: "form" | "template", itemId: string) => ({
  itemId,
  itemType,
  fileNames: ["logo.png"],
  fileTypes: { "logo.png": "image/png" },
});

describe("POST /api/hub/v0/storage/content/upload-urls", () => {
  beforeEach(() => {
    mockAuth.mockResolvedValue({ user: { id: "user-1" }, accessToken: "caller-token" });
    mockRequireHubAccess.mockResolvedValue(undefined);
    mockCheckAllPermissions.mockResolvedValue(AuthorizationResult.success());
    mockCreateAccess.mockReturnValue({ ownsItem: mockOwnsItem, canReadObject: vi.fn() });
    mockOwnsItem.mockImplementation(async ({ id }: { id: string }) => id === "1");
    mockGenerateUploadUrl.mockResolvedValue({ url: "https://store/content/f/1/x.png?sig" });
  });

  it.each(["form", "template"] as const)(
    "issues upload links for a %s of the caller's tenant",
    async (itemType) => {
      // Act
      const response = await POST(request(body(itemType, "1")));

      // Assert
      expect(response.status).toBe(200);
      expect(mockCreateAccess).toHaveBeenCalledWith("caller-token");
      expect(mockOwnsItem).toHaveBeenCalledWith({ kind: itemType, id: "1" });
      expect(mockGenerateUploadUrl).toHaveBeenCalledTimes(1);
    },
  );

  it.each(["form", "template"] as const)(
    "issues upload links only for a %s the signed-in tenant has",
    async (itemType) => {
      // Act
      const response = await POST(request(body(itemType, "9")));

      // Assert
      expect(response.status).toBe(404);
      expect(await response.json()).toMatchObject({ detail: "Item not found" });
      expect(mockGenerateUploadUrl).not.toHaveBeenCalled();
    },
  );
  it("checks and stores under the same trimmed item id", async () => {
    // Act
    const response = await POST(request(body("form", " 1 ")));

    // Assert
    expect(response.status).toBe(200);
    expect(mockOwnsItem).toHaveBeenCalledWith({ kind: "form", id: "1" });
    expect(mockGenerateUploadUrl).toHaveBeenCalledWith(
      expect.objectContaining({ folderPath: "f/1" }),
    );
  });

  it("rejects a request with no item before any ownership read", async () => {
    // Act
    const response = await POST(request({ ...body("form", ""), itemId: undefined }));

    // Assert
    expect(response.status).toBe(400);
    expect(mockOwnsItem).not.toHaveBeenCalled();
  });

  it("answers 502 and issues no link when the item cannot be checked", async () => {
    // Arrange
    mockOwnsItem.mockRejectedValue(new Error("API down"));

    // Act
    const response = await POST(request(body("form", "1")));

    // Assert
    expect(response.status).toBe(502);
    expect(mockGenerateUploadUrl).not.toHaveBeenCalled();
  });
  it.each([
    ["form", Permissions.Forms.Edit],
    ["template", Permissions.Templates.Edit],
  ] as const)("needs edit permission on a %s before any ownership read", async (itemType, permission) => {
    // Arrange
    mockCheckAllPermissions.mockResolvedValue(AuthorizationResult.forbidden("Forbidden"));

    // Act
    const response = await POST(request(body(itemType, "1")));

    // Assert
    expect(response.status).toBe(403);
    expect(mockCheckAllPermissions).toHaveBeenCalledWith([permission]);
    expect(mockOwnsItem).not.toHaveBeenCalled();
    expect(mockGenerateUploadUrl).not.toHaveBeenCalled();
  });

  it("rejects an item type other than form or template", async () => {
    // Act
    const response = await POST(request({ ...body("form", "1"), itemType: "theme" }));

    // Assert
    expect(response.status).toBe(400);
    expect(mockOwnsItem).not.toHaveBeenCalled();
  });
});
