import { render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Result } from "@/lib/result";
import type { Form } from "@/types";

vi.mock("next/server", () => ({}));

vi.mock("@/auth", () => ({
  auth: vi.fn(),
}));

vi.mock("@/features/auth/authorization", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/auth/authorization")>()),
  authorization: vi.fn(),
}));

vi.mock("@/lib/feature-flags", () => ({
  formAnalyticsFlag: vi.fn(),
  personalizationFlag: vi.fn().mockResolvedValue(false),
}));

vi.mock("@/features/forms/form-workspace/load-workspace-form.server", () => ({
  loadWorkspaceForm: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: vi.fn(),
  usePathname: () => "/forms/f1/analytics",
}));

vi.mock("@/features/form-analytics/ui/survey-dashboard-wrapper", () => ({
  SurveyDashboardWrapper: ({ surveyJson }: { surveyJson: object | null }) => (
    <div data-testid="survey-dashboard-wrapper">
      survey-dashboard {surveyJson == null ? "mock" : "custom"}
    </div>
  ),
}));

describe("Form Analytics Page", () => {
  const requireHubAccess = vi.fn().mockResolvedValue(undefined);

  beforeEach(async () => {
    const { auth } = await import("@/auth");
    const { authorization } = await import("@/features/auth/authorization");
    vi.mocked(auth).mockResolvedValue({
      user: { id: "u1", name: "Test", email: "test@example.com" },
      accessToken: "token",
    } as any);
    vi.mocked(authorization).mockResolvedValue({
      requireHubAccess,
      checkPermission: vi.fn().mockResolvedValue({ success: false }),
    } as any);
  });

  it("calls requireHubAccess for access control", async () => {
    const { formAnalyticsFlag } = await import("@/lib/feature-flags");
    const { loadWorkspaceForm } =
      await import("@/features/forms/form-workspace/load-workspace-form.server");
    vi.mocked(formAnalyticsFlag).mockResolvedValue(true);
    vi.mocked(loadWorkspaceForm).mockResolvedValue(
      Result.success({ id: "f1", name: "My Form" } as Form),
    );

    const FormAnalyticsPage = (
      await import("@/app/(main)/forms/[formId]/analytics/page")
    ).default;
    await FormAnalyticsPage({ params: Promise.resolve({ formId: "f1" }) });

    expect(requireHubAccess).toHaveBeenCalledTimes(1);
  });

  it("redirects to form when feature flag is disabled", async () => {
    const { formAnalyticsFlag } = await import("@/lib/feature-flags");
    const { redirect } = await import("next/navigation");
    vi.mocked(formAnalyticsFlag).mockResolvedValue(false);

    const FormAnalyticsPage = (
      await import("@/app/(main)/forms/[formId]/analytics/page")
    ).default;
    await FormAnalyticsPage({ params: Promise.resolve({ formId: "f1" }) });

    expect(redirect).toHaveBeenCalledWith("/forms/f1");
    expect(redirect).toHaveBeenCalledTimes(1);
  });

  it("renders not found when form does not exist", async () => {
    const { formAnalyticsFlag } = await import("@/lib/feature-flags");
    const { loadWorkspaceForm } =
      await import("@/features/forms/form-workspace/load-workspace-form.server");
    vi.mocked(formAnalyticsFlag).mockResolvedValue(true);
    vi.mocked(loadWorkspaceForm).mockResolvedValue(
      Result.error("Form not found", undefined, undefined, {
        statusCode: 404,
      }),
    );

    const FormAnalyticsPage = (
      await import("@/app/(main)/forms/[formId]/analytics/page")
    ).default;
    const result = await FormAnalyticsPage({
      params: Promise.resolve({ formId: "bad-id" }),
    });

    const { getByText } = render(result);
    expect(getByText("Form not found")).toBeDefined();
    expect(getByText(/couldn't find that form/i)).toBeDefined();
  });

  it("renders analytics page when form exists and flag is enabled", async () => {
    const { formAnalyticsFlag } = await import("@/lib/feature-flags");
    const { loadWorkspaceForm } =
      await import("@/features/forms/form-workspace/load-workspace-form.server");
    vi.mocked(formAnalyticsFlag).mockResolvedValue(true);
    vi.mocked(loadWorkspaceForm).mockResolvedValue(
      Result.success({ id: "f1", name: "Reporting Form" } as Form),
    );

    const FormAnalyticsPage = (
      await import("@/app/(main)/forms/[formId]/analytics/page")
    ).default;
    const result = await FormAnalyticsPage({
      params: Promise.resolve({ formId: "f1" }),
    });

    const { getByText, getByRole, getByTestId, container } = render(result);
    expect(getByRole("heading", { name: "Analytics" })).toBeDefined();
    expect(getByText(/Survey analytics and charts/i)).toBeDefined();
    expect(getByTestId("survey-dashboard-wrapper")).toBeDefined();
    expect(container).toMatchSnapshot();
  });
});
