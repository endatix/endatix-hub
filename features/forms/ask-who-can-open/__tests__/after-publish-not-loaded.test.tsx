import { configure, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  answerWell,
  open,
  openTo,
  press,
  whoCanOpen,
} from "../../publish-form/ui/__tests__/publish-dialog.harness";

const load = vi.hoisted(() => vi.fn());

vi.mock("../../publish-form/publication.action", () => ({
  startPublicationAction: vi.fn(),
  readPublicationAction: vi.fn(),
}));
vi.mock("../save-form-access.action", () => ({
  saveFormAccessAction: vi.fn(),
}));
vi.mock("@/components/ui/toast", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));
// As after a Hub update, when the file of the old build is gone.
vi.mock("../ui/after-publish-chunk", () => {
  load();
  throw new Error("ChunkLoadError: Loading chunk failed.");
});

configure({ asyncUtilTimeout: 6000 });

beforeEach(answerWell);

describe("when what follows a publish cannot load", () => {
  it("is loaded only once a publish starts", async () => {
    // Arrange
    await open({ isNew: true });
    expect(load).not.toHaveBeenCalled();

    // Act
    await press("Publish");

    // Assert
    await vi.waitFor(() => expect(load).toHaveBeenCalled());
  });

  it("asks nothing after a first publish, and says who can open the form and its link", async () => {
    // Arrange
    await open({ isNew: true });

    // Act
    await press("Publish");

    // Assert
    await screen.findByText(/^Only people in your organization can open/);
    screen.getByRole("dialog", { name: "Your form is live" });
    screen.getByRole("link", { name: "Change who can open it" });
    screen.getByText(/\/share\/42$/);
    screen.getByRole("button", { name: "Done" });
    expect(screen.queryByRole("radio")).toBeNull();
  });

  it("says who can open the form after a later publish", async () => {
    // Arrange
    whoCanOpen.mockResolvedValue(openTo({ isPublic: true }));
    await open();

    // Act
    await press("Publish");

    // Assert
    await screen.findByText(/^Anyone with the link can open this form/);
    expect(screen.queryByText(/\/share\/42$/)).toBeNull();
  });

  it("offers to check again when it could not read who can open the form", async () => {
    // Arrange
    whoCanOpen.mockRejectedValueOnce(new Error("offline"));
    await open({ isNew: true });
    await press("Publish");
    await screen.findByText(/could not check who can open/i);

    // Act
    await press("Check again");

    // Assert
    await screen.findByText(/^Only people in your organization can open/);
    expect(screen.queryByText(/could not check who can open/i)).toBeNull();
  });
});
