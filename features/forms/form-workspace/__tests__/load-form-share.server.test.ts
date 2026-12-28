import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadFormShare } from "../load-form-share.server";

const mocks = vi.hoisted(() => ({
  getWorkspaceForm: vi.fn(),
  checkPermission: vi.fn(),
}));

vi.mock("../load-workspace-form.server", () => ({
  getWorkspaceForm: mocks.getWorkspaceForm,
}));
vi.mock("@/features/auth/authorization", () => ({
  authorization: async () => ({ checkPermission: mocks.checkPermission }),
  Permissions: { Forms: { Edit: "forms.edit" } },
}));

const FORM = { id: "7", name: "Survey", isPublic: false, isEnabled: true };

describe("loadFormShare", () => {
  beforeEach(() => {
    mocks.getWorkspaceForm.mockResolvedValue({ success: true, data: FORM });
    mocks.checkPermission.mockResolvedValue({ success: true });
  });

  it("gives an editor the form's access, its settings page and its designer", async () => {
    // Arrange
    const formId = "7";

    // Act
    const share = await loadFormShare(formId);

    // Assert
    expect(share).toEqual({
      access: { isPublic: false, isEnabled: true },
      settingsHref: "/forms/7/settings",
      designerHref: "/forms/7/design",
    });
    expect(mocks.checkPermission).toHaveBeenCalledWith("forms.edit");
  });

  it("gives no page to change it without forms.edit", async () => {
    // Arrange
    mocks.checkPermission.mockResolvedValue({ success: false });

    // Act
    const share = await loadFormShare("7");

    // Assert
    expect(share.settingsHref).toBeUndefined();
    expect(share.designerHref).toBeUndefined();
  });

  it("leaves the access unknown when the form does not load", async () => {
    // Arrange
    mocks.getWorkspaceForm.mockResolvedValue({ success: false });

    // Act
    const share = await loadFormShare("7");

    // Assert
    expect(share.access).toBeNull();
  });
});
