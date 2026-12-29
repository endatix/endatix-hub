import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiResult } from "@/lib/endatix-api/shared/api-result";
import { Result } from "@/lib/result";
import { revalidatePath } from "next/cache";
import { mayCloseForm } from "../may-close-form.server";
import { setFormOpenAction } from "../set-form-open.action";
import type { Form } from "@/types";

const mocks = vi.hoisted(() => ({
  requireAllPermissions: vi.fn(),
  checkAllPermissions: vi.fn(),
  update: vi.fn(),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/auth", () => ({ auth: vi.fn(async () => ({ accessToken: "t" })) }));
vi.mock("@/features/auth/authorization", async () => ({
  ...(await import("@/features/auth/authorization/domain/permissions")),
  authorization: vi.fn(async () => mocks),
}));
vi.mock("@/lib/endatix-api", () => ({
  EndatixApi: class {
    forms = { update: mocks.update };
  },
}));

describe("setFormOpenAction", () => {
  beforeEach(() => {
    mocks.requireAllPermissions.mockResolvedValue(undefined);
    mocks.update.mockResolvedValue(ApiResult.success({ id: "7" }));
  });

  it.each([true, false])("sends only the state (open: %s)", async (isOpen) => {
    // Act
    const result = await setFormOpenAction("7", isOpen);

    // Assert
    expect(Result.isSuccess(result)).toBe(true);
    expect(mocks.update).toHaveBeenCalledWith("7", { isEnabled: isOpen });
    expect(revalidatePath).toHaveBeenCalledWith("/forms/7", "layout");
  });

  it("needs the publish permission besides edit, and sends nothing without it", async () => {
    // Arrange
    mocks.requireAllPermissions.mockRejectedValue(new Error("redirected"));

    // Act
    const refused = setFormOpenAction("7", false);

    // Assert
    await expect(refused).rejects.toThrow("redirected");
    expect(mocks.requireAllPermissions).toHaveBeenCalledWith([
      "access.apps.hub",
      "forms.edit",
      "forms.publish",
    ]);
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("returns the API's reason and refreshes nothing when it refuses", async () => {
    // Arrange
    mocks.update.mockResolvedValue(ApiResult.forbiddenError("Not allowed."));

    // Act
    const result = await setFormOpenAction("7", false);

    // Assert
    expect(Result.isError(result) && result.message).toBe("Not allowed.");
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});

describe("mayCloseForm", () => {
  it.each([
    { publishedAt: "2026-12-20T10:00:00Z", granted: true, offered: true },
    { publishedAt: "2026-12-20T10:00:00Z", granted: false, offered: false },
    { publishedAt: null, granted: true, offered: false },
  ])(
    "is $offered with publishedAt $publishedAt and the permission $granted",
    async ({ publishedAt, granted, offered }) => {
      // Arrange
      mocks.checkAllPermissions.mockResolvedValue({ success: granted });
      const form = { id: "7", isEnabled: true, publishedAt } as unknown as Form;

      // Act
      const mayClose = await mayCloseForm(form, mocks);

      // Assert
      expect(mayClose).toBe(offered);
    },
  );

  it("asks for the permissions the action asks for", async () => {
    // Arrange
    mocks.checkAllPermissions.mockResolvedValue({ success: true });
    const form = { publishedAt: "2026-12-20T10:00:00Z" } as unknown as Form;

    // Act
    await mayCloseForm(form, mocks);

    // Assert
    expect(mocks.checkAllPermissions).toHaveBeenCalledExactlyOnceWith([
      "forms.edit",
      "forms.publish",
    ]);
  });
});
