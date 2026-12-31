import { render, screen } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { FormDraft } from "@/lib/endatix-api/forms/draft-types";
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
