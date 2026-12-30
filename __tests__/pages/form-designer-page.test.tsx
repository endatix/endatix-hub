import { cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, it, vi } from "vitest";
import { auth } from "@/auth";
import { UnsecuredJWT } from "jose";
import FormDesignerPage from "@/app/(main)/forms/[formId]/design/page";
import { ApiResult } from "@/lib/endatix-api/shared/api-result";

const mocks = vi.hoisted(() => ({
  getForm: vi.fn(),
  passThrough: ({ children }: { children: ReactNode }) => children,
}));

vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("@/features/auth/authorization", async () => ({
  ...(await import("@/features/auth/authorization/domain/permissions")),
  authorization: async () => ({
    requireHubAccess: async () => {},
    checkPermission: async () => ({ success: true }),
  }),
}));
vi.mock("@/lib/endatix-api", async (original) => ({
  ...(await original<object>()),
  EndatixApi: class {
    tenant = { getSettings: async () => ApiResult.success({}) };
    folders = { list: async () => ApiResult.success([]) };
    forms = {
      get: mocks.getForm,
      drafts: { get: async () => ApiResult.success({ version: "0" }) },
    };
  },
}));
vi.mock("@/features/forms/edit-draft/designer-access.server", () => ({
  editorScope: async () => "1:2:42",
  localUserId: async () => "1",
}));
vi.mock("@/features/audience/server", () => ({
  loadDesignerAudience: async () => null,
}));
vi.mock("@/features/audience/get-audience-variables", () => ({}));
vi.mock("@/features/audience/find-participant", () => ({}));
vi.mock("@/features/audience/create-property", () => ({}));
vi.mock("@/features/audience/save-test-participants", () => ({}));
vi.mock("@/lib/feature-flags/flags", () => ({
  aiFeaturesFlag: async () => false,
}));
vi.mock(
  "@/features/forms/use-cases/design-form/get-current-conversation.use-case",
  () => ({ getCurrentConversationUseCase: async () => null }),
);
vi.mock("@/features/config/server", () => ({ getSurveyLicenseKey: vi.fn() }));
vi.mock("@/features/asset-storage/server", () => ({
  AssetStorageProvider: mocks.passThrough,
}));
vi.mock("@/lib/designer-runtime", () => ({
  DesignerRuntimeProvider: mocks.passThrough,
  DesignerRuntimeAccess: mocks.passThrough,
}));
vi.mock(
  "@/features/forms/use-cases/design-form/form-assistant.context",
  () => ({ FormAssistantProvider: mocks.passThrough }),
);
vi.mock("@/features/forms/publish-form/draft-checks-provider", () => ({
  FormDraftChecks: mocks.passThrough,
}));
vi.mock("@/features/forms/ui/designer/form-designer-wrapper", () => ({
  default: (props: {
    awaitsFirstPublish?: boolean;
    mayKeepCopies: boolean;
  }) => (
    <>
      <p>First publish to come: {String(props.awaitsFirstPublish)}</p>
      <p>Copies on this device: {String(props.mayKeepCopies)}</p>
    </>
  ),
}));

describe("the form designer page", () => {
  afterEach(cleanup);
  it.each([
    ["was never published", { publishedAt: null }, true],
    ["was published", { publishedAt: "2026-12-20T10:00:00Z" }, false],
    ["comes from an API that does not say", {}, false],
  ])(
    "tells the designer whether a form that %s awaits its first publish",
    async (_, form, awaits) => {
      // Arrange
      mocks.getForm.mockResolvedValue(
        ApiResult.success({
          id: "42",
          name: "Survey",
          isEnabled: true,
          ...form,
        }),
      );

      // Act
      render(
        await FormDesignerPage({
          params: Promise.resolve({ formId: "42" }),
          searchParams: Promise.resolve({}),
        }),
      );

      // Assert
      await screen.findByText(`First publish to come: ${awaits}`);
    },
  );

  it.each([
    ["the person's own session", {}, true],
    ["a support session", { act: "9", tid: "1" }, false],
  ])(
    "decides in %s whether this device keeps copies",
    async (_, claims, mayKeep) => {
      // Arrange
      const accessToken = new UnsecuredJWT(claims).encode();
      vi.mocked(auth).mockResolvedValue({ accessToken } as never);
      mocks.getForm.mockResolvedValue(
        ApiResult.success({ id: "42", name: "Survey", isEnabled: true }),
      );

      // Act
      render(
        await FormDesignerPage({
          params: Promise.resolve({ formId: "42" }),
          searchParams: Promise.resolve({}),
        }),
      );

      // Assert
      await screen.findByText(`Copies on this device: ${mayKeep}`);
    },
  );
});
