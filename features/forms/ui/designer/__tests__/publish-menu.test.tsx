import { useState, type ComponentProps } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useDraftChanges } from "../../../publish-form/use-draft-changes";
import { PublishMenu } from "../publish-menu";

vi.mock("../../../publish-form/use-draft-changes", () => ({
  useDraftChanges: vi.fn(),
}));

const onDiscard = vi.fn();

type MenuProps = ComponentProps<typeof PublishMenu>;

/** The designer keeps whether the changes are open. */
function Menu(props: Omit<MenuProps, "isViewing" | "onViewingChange">) {
  const [isViewing, setIsViewing] = useState(false);
  return (
    <PublishMenu
      {...props}
      isViewing={isViewing}
      onViewingChange={setIsViewing}
    />
  );
}

function renderMenu(
  blockedBy: (isPublishing: boolean) => string | undefined = () => undefined,
) {
  render(
    <Menu
      publishButton={<button type="button">Publish</button>}
      canAct
      owner={{ formId: "1" } as never}
      head={{ version: "3", hasUnpublishedChanges: true } as never}
      isPublishing
      isUnsaved={false}
      blockedBy={blockedBy}
      trigger={{ current: null }}
      onDiscard={onDiscard}
    />,
  );
}

const openMenu = () =>
  fireEvent.keyDown(screen.getByRole("button", { name: "Draft actions" }), {
    key: "Enter",
  });
const item = (name: RegExp) => screen.getByRole("menuitem", { name });

beforeEach(() => {
  vi.mocked(useDraftChanges).mockReturnValue({
    state: {
      step: "ready",
      isOther: false,
      changes: {
        publishedNumber: 3,
        isListed: true,
        total: 1,
        shown: 1,
        pages: [],
      },
    },
    readAgain: vi.fn(),
  } as never);
});

describe("PublishMenu", () => {
  it("offers View changes above Discard changes", () => {
    // Arrange
    renderMenu();

    // Act
    openMenu();

    // Assert
    expect(
      screen.getAllByRole("menuitem").map((entry) => entry.textContent),
    ).toEqual(["View changes", "Discard changes…"]);
  });

  it("opens the list of changes, already unfolded", async () => {
    // Arrange
    renderMenu();
    openMenu();

    // Act
    fireEvent.click(item(/View changes/));

    // Assert
    expect(await screen.findByRole("dialog")).toBeTruthy();
    expect(
      screen.getByRole("button", { name: /What changed since v3/ }),
    ).toHaveProperty("ariaExpanded", "true");
  });

  it("says why changes cannot be viewed, and opens nothing", () => {
    // Arrange
    renderMenu((isPublishing) => (isPublishing ? "Wait." : "You are offline."));
    openMenu();

    // Act
    fireEvent.click(item(/View changes/));

    // Assert
    expect(item(/View changes/).textContent).toContain("You are offline.");
    expect(item(/View changes/).getAttribute("aria-disabled")).toBe("true");
    expect(item(/Discard/).textContent).toContain("Wait.");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("keeps only Publish for an author with no draft to act on", () => {
    // Act
    render(
      <Menu
        publishButton={<button type="button">Publish</button>}
        canAct={false}
        owner={{ formId: "1" } as never}
        head={{ version: "3" } as never}
        isPublishing={false}
        isUnsaved={false}
        blockedBy={() => undefined}
        trigger={{ current: null }}
        onDiscard={onDiscard}
      />,
    );

    // Assert
    expect(screen.getAllByRole("button")).toHaveLength(1);
  });
});
