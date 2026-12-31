import { render, screen } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { FormDraft } from "@/lib/endatix-api/forms/draft-types";
import { TooltipProvider } from "@/components/ui/tooltip";
import { loadDetails } from "../../../view-status/status-popover";
import { DesignerPublishMenu } from "../designer-publish-menu";

vi.mock("../../../publish-form/use-draft-changes", () => ({
  useDraftChanges: () => ({
    state: {
      step: "ready",
      isOther: false,
      changes: { publishedNumber: 3, isListed: true, total: 0, pages: [] },
    },
    readAgain: vi.fn(),
  }),
}));

type Props = Parameters<typeof DesignerPublishMenu>[0];

describe("View changes", () => {
  // A first import can outlast a wait on a loaded runner.
  beforeAll(async () => {
    await loadDetails();
  });

  it("says the list leaves out edits that are not saved", async () => {
    // Arrange & Act: opened while the edit made meanwhile is still unsaved.
    render(
      <DesignerPublishMenu
        draft={{
          owner: { formId: "1" } as Props["draft"]["owner"],
          head: {
            version: "3",
            activeNumber: 3,
            hasUnpublishedChanges: true,
          } as FormDraft,
          controller: { isSaved: false } as Props["draft"]["controller"],
          isUnsaved: true,
        }}
        publishing={{ view: { step: "idle" }, isFirstPublish: false } as never}
        canPublish
        hasJsonErrors={false}
        isViewing
        onViewingChange={vi.fn()}
        trigger={{ current: null }}
        onDiscard={vi.fn()}
      />,
    );

    // Assert
    await screen.findByText(/Your unsaved changes are not in this list/);
    expect(screen.queryByText(/respondents already have/)).toBeNull();
  });
});

const menu = (
  changes: { published?: boolean; hasChanges?: boolean; isUnsaved?: boolean },
  canPublish = true,
) => {
  const { published = true, hasChanges = false, isUnsaved = false } = changes;
  return (
    <DesignerPublishMenu
      draft={{
        owner: { formId: "1" } as Props["draft"]["owner"],
        head: {
          version: "3",
          activeNumber: published ? 3 : null,
          hasUnpublishedChanges: hasChanges,
        } as FormDraft,
        controller: undefined as unknown as Props["draft"]["controller"],
        isUnsaved,
      }}
      publishing={
        { view: { step: "idle" }, isFirstPublish: !published } as never
      }
      canPublish={canPublish}
      hasJsonErrors={false}
      isViewing={false}
      onViewingChange={vi.fn()}
      trigger={{ current: null }}
      onDiscard={vi.fn()}
    />
  );
};

const renderMenu = (element: React.ReactElement) =>
  render(element, { wrapper: TooltipProvider });

const mark = () => document.querySelector("[data-unpublished-mark]");

describe("The unpublished mark on Publish", () => {
  it.each([
    ["saved changes", { hasChanges: true }],
    ["edits still to be saved", { isUnsaved: true }],
  ])("is shown for %s, without renaming the button", (_name, changes) => {
    // Act
    renderMenu(menu(changes));

    // Assert
    const button = screen.getByRole("button", { name: "Publish" });
    expect(button.contains(mark())).toBe(true);
    expect(button.getAttribute("title")).toBe("Unpublished changes");
  });

  it.each([
    ["the live version matches", {}],
    ["nothing was ever published", { published: false, hasChanges: true }],
  ])("is left out when %s", (_name, changes) => {
    // Act
    renderMenu(menu(changes));

    // Assert
    expect(mark()).toBeNull();
  });

  it("stays on Publish while the author cannot publish", () => {
    // Act
    renderMenu(menu({ hasChanges: true }, false));

    // Assert
    expect(
      screen.getByRole("button", { name: "Publish" }).contains(mark()),
    ).toBe(true);
  });
});
