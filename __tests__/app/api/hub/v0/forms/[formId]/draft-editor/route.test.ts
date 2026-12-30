import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";
import { GET } from "@/app/api/hub/v0/forms/[formId]/draft-editor/route";
import { auth } from "@/auth";
import {
  authorization,
  AuthorizationResult,
  Permissions,
} from "@/features/auth/authorization";
import { ownerHeaders } from "@/features/forms/edit-draft/owner-headers";
import { ApiResult, EndatixApi } from "@/lib/endatix-api";

vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("@/features/auth/authorization", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/auth/authorization")>()),
  authorization: vi.fn(),
}));
vi.mock("@/lib/endatix-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/endatix-api")>()),
  EndatixApi: vi.fn(),
}));

const get = vi.fn();
const checkAllPermissions = vi.fn();
const own = ownerHeaders({ formId: "42", scope: '["1","7","42"]' });
const read = (headers: HeadersInit = own) =>
  GET({ headers: new Headers(headers) } as NextRequest, {
    params: Promise.resolve({ formId: "42" }),
  });

describe("GET draft-editor", () => {
  beforeEach(() => {
    vi.mocked(auth).mockResolvedValue({ accessToken: "token" } as never);
    checkAllPermissions.mockResolvedValue(AuthorizationResult.success());
    vi.mocked(authorization).mockResolvedValue({
      checkAllPermissions,
      getAuthorizationData: async () =>
        AuthorizationResult.success({ tenantId: "1", userId: "7" }),
    } as never);
    vi.mocked(EndatixApi).mockImplementation(function () {
      return { forms: { drafts: { get } } } as never;
    });
  });

  it("says who saved the draft last, without the survey, and is never cached", async () => {
    // Arrange
    const by = {
      version: "8",
      lastModifiedBy: { kind: "user", userId: "7" },
      lastModifiedByName: "Ada Lovelace",
    };
    get.mockResolvedValue(
      ApiResult.success({
        ...by,
        jsonData: '{"title":"Secret"}',
        lastModifiedAt: new Date().toISOString(),
      }),
    );

    // Act
    const response = await read();

    // Assert
    expect(await response.json()).toEqual({ ...by, isRecent: true });
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });

  it("answers null when the draft cannot be read", async () => {
    // Arrange
    get.mockResolvedValue(ApiResult.networkError("offline"));

    // Act & Assert
    expect(await (await read()).json()).toBeNull();
  });

  it("reads nothing without the permission to edit", async () => {
    // Arrange
    checkAllPermissions.mockResolvedValue(AuthorizationResult.forbidden("No."));

    // Act
    const response = await read();

    // Assert
    expect(await response.json()).toBeNull();
    expect(checkAllPermissions).toHaveBeenCalledWith([
      Permissions.Access.Hub,
      Permissions.Forms.Edit,
    ]);
    expect(get).not.toHaveBeenCalled();
  });

  it("reads nothing for another account than the one that opened the page", async () => {
    // Arrange
    const other = ownerHeaders({ formId: "42", scope: '["1","8","42"]' });

    // Act
    const response = await read(other);

    // Assert
    expect(await response.json()).toBeNull();
    expect(get).not.toHaveBeenCalled();
  });

  it("asks a page that does not name its designer to reload", async () => {
    // Act
    const response = await read({});

    // Assert
    expect(response.status).toBe(400);
    expect(get).not.toHaveBeenCalled();
  });
});
