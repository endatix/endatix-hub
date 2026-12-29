import { act, configure, fireEvent, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  answerWell,
  bodies,
  button,
  checkedRun,
  checkRun,
  finding,
  open,
  press,
  read,
  refused,
  start,
  startedWith,
  tick,
} from "./publish-dialog.harness";

vi.mock("../../publication.action", () => ({
  startPublicationAction: vi.fn(),
  readPublicationAction: vi.fn(),
}));
vi.mock("@/components/ui/toast", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

configure({ asyncUtilTimeout: 6000 });
beforeEach(answerWell);

/** The API's finding about a live form that changed outside the draft: no place, a blank key suffix. */
const liveChanged = (liveHash: string) =>
  finding("draft/live-changed:", "", {
    code: "draft/live-changed",
    message:
      "The live form was changed outside this draft, for example by a script. Publishing replaces that change.",
    path: {},
    data: { liveContentHash: liveHash },
    reviewToken: `token-${liveHash}`,
  });
const changedLive = liveChanged("one");
const proofOf = (liveHash: string) => [
  { key: "draft/live-changed:", reviewToken: `token-${liveHash}` },
];
/** The publication that stops because the live form changed after the check. */
const refusesOnce = (liveHash = "one") =>
  read.mockResolvedValueOnce({
    kind: "run",
    run: refused(liveChanged(liveHash)),
  });

describe("a live form that changed outside the draft", () => {
  it("is asked for afresh every time the dialog opens", async () => {
    // Arrange
    await open();
    await screen.findByText("No problems found.");
    await press("Cancel");

    // Act
    await press("Open");

    // Assert
    await screen.findByText("No problems found.");
    expect(bodies()).toEqual([
      { version: "3", refresh: true },
      { version: "3", refresh: true },
    ]);
  });

  it("publishes nothing when the author cancels", async () => {
    // Arrange
    checkRun.mockResolvedValue(checkedRun(changedLive));
    await open();
    await screen.findByText(changedLive.message);

    // Act
    await press("Cancel");

    // Assert
    expect(start).not.toHaveBeenCalled();
  });

  it("starts one publication for a double click on the yes", async () => {
    // Arrange
    checkRun.mockResolvedValue(checkedRun(changedLive));
    await open();
    await screen.findByText(changedLive.message);
    await tick();

    // Act
    await act(async () => {
      fireEvent.click(button("Publish anyway"), { detail: 1 });
      fireEvent.click(button("Publish anyway"), { detail: 2 });
    });

    // Assert
    expect(start).toHaveBeenCalledOnce();
    expect(startedWith()[2]).toEqual(proofOf("one"));
  });

  it("warns when the publication is refused for it, without saying the live form is unchanged", async () => {
    // Arrange
    refusesOnce();
    await open();
    await screen.findByText("No problems found.");

    // Act
    await press("Publish");

    // Assert
    await screen.findByText("Review before publishing");
    expect(screen.getByText(changedLive.message)).toBeTruthy();
    expect(screen.getByText("Nothing was published.")).toBeTruthy();
    expect(screen.queryByText(/live form is unchanged/)).toBeNull();
    expect(button("Publish anyway").disabled).toBe(true);
  });

  it("publishes nothing more when the author goes back to editing", async () => {
    // Arrange
    refusesOnce();
    await open();
    await press("Publish");
    await screen.findByText(changedLive.message);

    // Act
    await press("Back to editing");

    // Assert
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(start).toHaveBeenCalledOnce();
  });

  it("publishes with the yes to the refusal", async () => {
    // Arrange
    refusesOnce();
    await open();
    await press("Publish");
    await screen.findByText(changedLive.message);
    await tick();

    // Act
    await act(async () => {
      fireEvent.click(button("Publish anyway"), { detail: 1 });
      fireEvent.click(button("Publish anyway"), { detail: 2 });
    });

    // Assert
    await screen.findByText("v5 is live");
    expect(start).toHaveBeenCalledTimes(2);
    expect(startedWith()[2]).toEqual(proofOf("one"));
  });

  it("sends the same yes again after a lost answer, and warns about a refusal", async () => {
    // Arrange
    checkRun.mockResolvedValue(checkedRun(changedLive));
    start.mockRejectedValueOnce(new Error("offline"));
    refusesOnce("two");
    await open();
    await screen.findByText(changedLive.message);
    await tick();

    // Act
    await press("Publish anyway");

    // Assert
    await screen.findByText("Review before publishing");
    expect(start.mock.calls.map(([, , proofs]) => proofs)).toEqual([
      proofOf("one"),
      proofOf("one"),
    ]);
    expect(screen.getByRole("checkbox").ariaChecked).toBe("false");
  });

  it("asks again when the live form changed once more", async () => {
    // Arrange
    checkRun.mockResolvedValue(checkedRun(changedLive));
    refusesOnce("two");
    await open();
    await screen.findByText(changedLive.message);
    await tick();

    // Act
    await press("Publish anyway");

    // Assert
    await screen.findByText("Review before publishing");
    expect(screen.getByRole("checkbox").ariaChecked).toBe("false");
    await tick();
    await press("Publish anyway");
    expect(startedWith()[2]).toEqual(proofOf("two"));
  });
});
