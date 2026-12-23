import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getWorkspaceForm } from "@/features/forms/form-workspace/load-workspace-form.server";
import { ApiResult } from "@/lib/endatix-api/shared/api-result";
import { SampleResponseSlot } from "@/app/(main)/forms/[formId]/submissions/ui/sample-response-slot";

const mocks = vi.hoisted(() => ({
  evaluatePermissions: vi.fn(),
  getSettings: vi.fn(),
}));

vi.mock("@/features/auth", () => ({ getSession: vi.fn() }));
vi.mock("@/features/auth/authorization", async () => ({
  ...(await import("@/features/auth/authorization/domain/permissions")),
  authorization: async () => ({
    evaluatePermissions: mocks.evaluatePermissions,
  }),
}));
vi.mock("@/features/forms/form-workspace/load-workspace-form.server", () => ({
  getWorkspaceForm: vi.fn(),
}));
vi.mock("@/lib/endatix-api", () => ({
  EndatixApi: class {
    tenant = { getSettings: mocks.getSettings };
  },
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/components/providers/endatix-config-provider", () => ({
  useEndatixConfig: () => ({ extensionsEnabled: true }),
}));
vi.mock("@/features/submissions/sample-response/add-sample-response", () => ({
  addSampleResponse: vi.fn(),
}));

const ALLOWED = {
  "access.apps.hub": true,
  "submissions.create.onbehalf": true,
  "forms.test": true,
};
const NOTICE = "Your webhook receives it too, marked as a test.";
const OWN = (events: object) => JSON.stringify({ Events: events });
const ON = { IsEnabled: true, WebHookEndpoints: [{ Url: "https://a.test" }] };
const tenantWebhook = (isEnabled: boolean, url: string) =>
  ApiResult.success({
    webHookSettings: {
      events: {
        SubmissionCompleted: { isEnabled, webHookEndpoints: [{ url }] },
      },
    },
  });

async function renderSlot(form: object = {}) {
  vi.mocked(getWorkspaceForm).mockResolvedValue(
    ApiResult.success({ id: "5", isEnabled: true, ...form }) as never,
  );
  render(await SampleResponseSlot({ formId: "5" }));
}
const button = () =>
  screen.queryByRole<HTMLButtonElement>("button", {
    name: "Add sample response",
  });

describe("SampleResponseSlot", () => {
  afterEach(cleanup);
  beforeEach(() => {
    mocks.evaluatePermissions.mockResolvedValue({
      success: true,
      data: ALLOWED,
    });
    mocks.getSettings.mockResolvedValue(ApiResult.success({}));
  });

  it.each([
    ["published", { awaitsFirstPublish: false }],
    ["read from an API that does not say", {}],
  ])("shows the button for a form that is %s", async (_name, form) => {
    // Act
    await renderSlot(form);

    // Assert
    expect(button()?.disabled).toBe(false);
    expect(screen.queryByText(/webhook/i)).toBeNull();
  });

  it("shows nothing before the first publish", async () => {
    // Act
    await renderSlot({ awaitsFirstPublish: true });

    // Assert
    expect(button()).toBeNull();
  });

  it.each(["submissions.create.onbehalf", "forms.test"])(
    "shows nothing without %s",
    async (permission) => {
      // Arrange
      mocks.evaluatePermissions.mockResolvedValue({
        success: true,
        data: { ...ALLOWED, [permission]: false },
      });

      // Act
      await renderSlot();

      // Assert
      expect(button()).toBeNull();
    },
  );

  it("is disabled for a form that is off, and says why", async () => {
    // Act
    await renderSlot({ isEnabled: false });

    // Assert
    expect(button()?.disabled).toBe(true);
    expect(
      screen.queryByText("This form is off, so it takes no responses."),
    ).not.toBeNull();
  });

  it.each([
    ["the form's own", OWN({ SubmissionCompleted: ON }), false, true],
    ["the organization's", undefined, true, true],
    [
      "neither: the form's own settings leave the event out",
      OWN({}),
      true,
      false,
    ],
    ["neither: the organization's is off", undefined, false, false],
  ])("webhook: %s", async (_name, webHookSettingsJson, isOn, isSaid) => {
    // Arrange
    mocks.getSettings.mockResolvedValue(tenantWebhook(isOn, "https://b.test"));

    // Act
    await renderSlot({ webHookSettingsJson });

    // Assert
    expect(screen.queryByText(NOTICE) !== null).toBe(isSaid);
  });

  it("does not promise silence when the webhook settings cannot be read", async () => {
    // Arrange
    mocks.getSettings.mockResolvedValue(ApiResult.unknownError("down"));

    // Act
    await renderSlot();

    // Assert
    expect(screen.queryByText(/If a webhook is set up/)).not.toBeNull();
  });
});
