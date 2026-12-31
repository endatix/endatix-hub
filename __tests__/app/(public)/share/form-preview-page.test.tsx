import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import FormPreviewPage from "@/app/(public)/share/[formId]/preview/page";

const requireHubAccess = vi.fn();
vi.mock("@/auth", () => ({ auth: async () => ({ accessToken: "token" }) }));
vi.mock("@/features/auth/authorization", () => ({
  authorization: async () => ({ requireHubAccess }),
}));
vi.mock("@/features/asset-storage/server", () => ({
  AssetStorageProvider: ({ children }: { children: React.ReactNode }) =>
    children,
}));
const loadFormPreview = vi.hoisted(() => vi.fn());
vi.mock("@/features/forms/preview-form/server", () => ({
  loadFormPreview,
  toPreviewVersion: (value: unknown) => value,
}));
vi.mock("@/features/forms/preview-form/survey", () => ({
  FormPreviewSurvey: ({ formId }: { formId: string }) => <p>Form {formId}</p>,
}));
vi.mock("@/lib/endatix-api", () => ({ EndatixApi: class {} }));

const props = {
  params: Promise.resolve({ formId: "7" }),
  searchParams: Promise.resolve({ version: "live" }),
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("form preview page", () => {
  it("draws the asked version for signed-in staff", async () => {
    // Arrange
    loadFormPreview.mockResolvedValue({
      status: "ready",
      definition: {},
      customQuestions: [],
    });

    // Act
    render(await FormPreviewPage(props));

    // Assert
    expect(requireHubAccess).toHaveBeenCalled();
    expect(loadFormPreview).toHaveBeenCalledWith(
      expect.anything(),
      "7",
      "live",
    );
    expect(screen.getByText("Form 7")).toBeTruthy();
  });

  it("says why the form cannot be previewed", async () => {
    // Arrange
    loadFormPreview.mockResolvedValue({
      status: "unavailable",
      message: "Your role does not allow this.",
    });

    // Act
    render(await FormPreviewPage(props));

    // Assert
    expect(screen.getByRole("alert").textContent).toBe(
      "Your role does not allow this.",
    );
  });

  it("reads nothing for a person who is turned away", async () => {
    // Arrange
    requireHubAccess.mockRejectedValueOnce(new Error("redirect"));

    // Act and assert
    await expect(FormPreviewPage(props)).rejects.toThrow("redirect");
    expect(loadFormPreview).not.toHaveBeenCalled();
  });
});
