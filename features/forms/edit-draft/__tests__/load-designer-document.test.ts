import { beforeEach, describe, expect, it, vi } from "vitest";
import { Permissions, type authorization } from "@/features/auth/authorization";
import { ApiResult, type EndatixApi } from "@/lib/endatix-api";
import { formPublishFlag } from "@/lib/feature-flags/form-publish";
import { Result } from "@/lib/result";
import { loadDesignerDocument } from "../load-designer-document.server";

vi.mock("@/lib/feature-flags/form-publish", () => ({
  formPublishFlag: vi.fn(),
}));

const readLive = vi.fn();
const readDraft = vi.fn();
const requirePermission = vi.fn();
const api = {
  definitions: { get: readLive },
  forms: { drafts: { get: readDraft } },
} as unknown as EndatixApi;
const access = {
  requirePermission,
  getAuthorizationData: async () => ({
    success: true,
    data: { tenantId: "1", userId: "7" },
  }),
} as unknown as Awaited<ReturnType<typeof authorization>>;
const form = { id: "42", activeDefinitionId: "5" };
const load = (opened: { id: string; activeDefinitionId?: string } = form) =>
  loadDesignerDocument(api, opened, access);

describe("flag off", () => {
  beforeEach(() => {
    vi.mocked(formPublishFlag).mockResolvedValue(false);
  });

  it.each([
    ["the live definition", '{"title":"Live"}', { title: "Live" }],
    ["an empty designer for a definition that is not JSON", "{", null],
  ])("opens %s and never reads the draft", async (_, jsonData, formJson) => {
    // Arrange
    readLive.mockResolvedValue(ApiResult.success({ jsonData }));

    // Act
    const opened = await load();

    // Assert
    expect(opened).toEqual(Result.success({ formJson }));
    expect(readLive).toHaveBeenCalledWith("42", "5");
    expect(readDraft).not.toHaveBeenCalled();
    expect(requirePermission).not.toHaveBeenCalled();
  });

  it("opens an empty designer for a form without a definition", async () => {
    // Act & Assert
    expect(await load({ id: "42" })).toEqual(
      Result.success({ formJson: null }),
    );
  });
});

describe("flag on", () => {
  const head = { version: "3", jsonData: '{"title":"Draft"}' };
  beforeEach(() => {
    vi.mocked(formPublishFlag).mockResolvedValue(true);
    requirePermission.mockResolvedValue(undefined);
    readDraft.mockResolvedValue(ApiResult.success(head));
  });

  it("opens the draft for this tenant, user and form, and never reads the live definition", async () => {
    // Act
    const opened = await load();

    // Assert
    const draft = { formId: "42", scope: '["1","7","42"]', head };
    expect(opened).toEqual(Result.success({ formJson: null, draft }));
    expect(requirePermission).toHaveBeenCalledWith(Permissions.Forms.Edit);
    expect(readLive).not.toHaveBeenCalled();
  });

  it("does not read the draft for someone who may not edit the form", async () => {
    // Arrange
    requirePermission.mockRejectedValue(new Error("forbidden"));

    // Act & Assert
    await expect(load()).rejects.toThrow("forbidden");
    expect(readDraft).not.toHaveBeenCalled();
  });

  it("reports a failed draft read instead of opening the live form", async () => {
    // Arrange
    readDraft.mockResolvedValue(ApiResult.serverError("Down."));

    // Act
    const opened = await load();

    // Assert
    expect(Result.isError(opened)).toBe(true);
    expect(readLive).not.toHaveBeenCalled();
  });
});
