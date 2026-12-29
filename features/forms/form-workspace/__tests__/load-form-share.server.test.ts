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
  Permissions: { Forms: { Edit: "forms.edit", Publish: "forms.publish" } },
}));

const FORM = { id: "7", name: "Survey", isPublic: false, isEnabled: true };

describe("loadFormShare", () => {
  beforeEach(() => {
    mocks.getWorkspaceForm.mockResolvedValue({ success: true, data: FORM });
    mocks.checkPermission.mockResolvedValue({ success: true });
  });

  it("gives an editor who may publish the form's access, its settings page and its designer", async () => {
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
  });

  it.each([
    ["forms.edit", { settingsHref: "/forms/7/settings" }],
    ["forms.publish", {}],
  ])("offers no designer to someone with only %s", async (granted, links) => {
    // Arrange
    mocks.checkPermission.mockImplementation(async (permission: string) => ({
      success: permission === granted,
    }));

    // Act
    const { access: _access, ...offered } = await loadFormShare("7");

    // Assert
    expect(offered).toEqual(links);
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
