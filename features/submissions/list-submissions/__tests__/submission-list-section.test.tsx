import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SubmissionListUrlState } from "@/features/submissions/list-submission-query";
import { SubmissionListSection } from "../ui/submission-list-section";

const mocks = vi.hoisted(() => ({
  loadPage: vi.fn(),
  redirect: vi.fn(),
  table: vi.fn(),
}));
const SHARE = { access: { isPublic: false, isEnabled: true } };

vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/features/auth", () => ({ getSession: vi.fn() }));
vi.mock("@/lib/feature-flags/flags", () => ({ reportingExportFlag: vi.fn() }));
vi.mock(
  "@/features/submissions/browse-submissions/browse-submissions.server",
  () => ({ loadSubmissionExportAccess: vi.fn() }),
);
vi.mock("@/features/forms/form-workspace/load-form-share.server", () => ({
  loadFormShare: async () => SHARE,
}));
vi.mock("../list-submissions.server", () => ({
  loadSubmissionListPage: mocks.loadPage,
}));
vi.mock("@/features/submissions/ui/submissions-with-filters", () => ({
  SubmissionsWithFilters: mocks.table,
}));
vi.mock("@/components/error-handling/not-found", () => ({
  NotFoundComponent: ({ notFoundTitle }: { notFoundTitle: string }) => (
    <div>{notFoundTitle}</div>
  ),
}));
vi.mock("@/components/error-handling/error-page", () => ({
  HubPageLoadError: () => <div>Load error</div>,
}));

async function renderSection() {
  const listState = {} as SubmissionListUrlState;
  render(await SubmissionListSection({ formId: "7", listState }));
}

describe("SubmissionListSection", () => {
  beforeEach(() => {
    mocks.table.mockReturnValue(<div>Submissions table</div>);
  });

  it("gives the list who can open the form, for its Share button", async () => {
    // Arrange
    mocks.loadPage.mockResolvedValue({ kind: "ready", model: { formId: "7" } });

    // Act
    await renderSection();

    // Assert
    expect(screen.getByText("Submissions table")).toBeDefined();
    expect(mocks.table.mock.calls[0][0]).toMatchObject({
      formId: "7",
      share: SHARE,
    });
  });

  it.each([
    { kind: "notFound", text: "Form not found" },
    { kind: "error", text: "Load error" },
  ])("shows its own page when the load ends $kind", async ({ kind, text }) => {
    // Arrange
    mocks.loadPage.mockResolvedValue({ kind });

    // Act
    await renderSection();

    // Assert
    expect(screen.getByText(text)).toBeDefined();
  });

  it("redirects when the load asks for it", async () => {
    // Arrange
    mocks.loadPage.mockResolvedValue({ kind: "redirect", href: "/forms/7" });

    // Act
    await renderSection();

    // Assert
    expect(mocks.redirect).toHaveBeenCalledWith("/forms/7");
  });
});
