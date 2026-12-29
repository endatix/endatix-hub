import {
  act,
  configure,
  fireEvent,
  screen,
  waitFor,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FormPublication } from "@/lib/endatix-api/forms/publication-types";
import {
  answerWell,
  checkedRun,
  checkRun,
  finding,
  findRunning,
  open,
  press,
  read,
  refused,
  run,
  savedAs,
  start,
  startedWith,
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

const button = (name: string) =>
  screen.getByRole<HTMLButtonElement>("button", { name });
const warning = finding("a", "q");
const tick = () => act(async () => screen.getByRole("checkbox").click());
const bodies = () =>
  checkRun.mock.calls.flatMap(([init]) =>
    init?.body ? [JSON.parse(String(init.body))] : [],
  );
const checking = () => run({ id: "70", mode: "check", status: "checking" });

describe("the check when the dialog opens", () => {
  it("says that the saved draft has no problems", async () => {
    // Act
    await open();

    // Assert
    expect(await screen.findByText("No problems found.")).toBeTruthy();
    expect(bodies()).toEqual([{ version: "3", refresh: true }]);
    expect(button("Publish").ariaDisabled).not.toBe("true");
  });

  it("shows a warning in place, and publishes with the yes to it", async () => {
    // Arrange
    checkRun.mockResolvedValue(checkedRun(warning));
    await open();
    await screen.findByText(warning.message);
    expect(screen.getByText("Publish this form?")).toBeTruthy();
    expect(button("Publish anyway").ariaDisabled).toBe("true");

    // Act
    await tick();
    await press("Publish anyway");

    // Assert
    expect(startedWith()[2]).toEqual([{ key: "a", reviewToken: "token-a" }]);
  });

  it("does not publish a draft with a blocking problem, until it is checked again", async () => {
    // Arrange
    checkRun.mockResolvedValueOnce(
      checkedRun(finding("a", "q", { blocking: true })),
    );
    await open();
    await screen.findByText("Fix before publishing");
    expect(button("Publish").ariaDisabled).toBe("true");

    // Act
    await press("Check again");

    // Assert
    await screen.findByText("No problems found.");
    expect(bodies()).toEqual([
      { version: "3", refresh: true },
      { version: "3", refresh: true },
    ]);
    expect(button("Publish").ariaDisabled).not.toBe("true");
  });

  it("does not hold up a publish, and ends with it", async () => {
    // Arrange
    let answer = (_: FormPublication) => {};
    checkRun.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    await open();
    expect(screen.getByText("Checking the draft…")).toBeTruthy();

    // Act
    await press("Publish");
    await act(async () => answer(checkedRun(warning)));

    // Assert
    expect(startedWith()[2]).toEqual([]);
    expect(screen.queryByText(warning.message)).toBeNull();
    expect(await screen.findByText("v5 is live")).toBeTruthy();
  });

  it("follows a check that is still running", async () => {
    // Arrange
    checkRun.mockResolvedValueOnce(checking());

    // Act
    await open();

    // Assert
    expect(await screen.findByText("No problems found.")).toBeTruthy();
    expect(bodies()).toHaveLength(1);
    expect(checkRun).toHaveBeenCalledTimes(2);
  });

  it("leaves a failed check to the publish", async () => {
    // Arrange
    checkRun.mockResolvedValue(
      run({ status: "failed", completedAt: "2026-12-22T10:00:02Z" }),
    );

    // Act
    await open();

    // Assert
    await screen.findByText("The draft is checked when you publish.");
    expect(bodies()).toHaveLength(1);
    expect(button("Publish").ariaDisabled).not.toBe("true");
  });

  it.each([
    ["the check cannot start", null],
    ["a refusal names no problem", { ...checkedRun(), status: "refused" }],
  ])("leaves it to the publish when %s", async (_, answer) => {
    // Arrange
    checkRun.mockResolvedValue(answer as FormPublication | null);

    // Act
    await open();

    // Assert
    await screen.findByText("The draft is checked when you publish.");
    expect(button("Publish").ariaDisabled).not.toBe("true");
  });

  it("checks nothing while there are unsaved edits", async () => {
    // Act
    await open({ isUnsaved: true });

    // Assert
    await screen.findByText("The draft is checked when you publish.");
    expect(checkRun).not.toHaveBeenCalled();
  });

  it("asks again about warnings after the draft was saved again", async () => {
    // Arrange
    checkRun.mockResolvedValue(checkedRun(warning));
    const save = await open();
    await screen.findByText(warning.message);
    await tick();

    // Act
    save("4");

    // Assert
    await waitFor(() =>
      expect(bodies()).toEqual([
        { version: "3", refresh: true },
        { version: "4", refresh: true },
      ]),
    );
    await screen.findByText(warning.message);
    expect(screen.getByRole("checkbox").ariaChecked).toBe("false");
    expect(button("Publish anyway").ariaDisabled).toBe("true");
  });

  it("sends no yes for a draft that the save replaced", async () => {
    // Arrange
    checkRun.mockResolvedValue(checkedRun(warning));
    savedAs.mockReturnValue("4");
    await open();
    await screen.findByText(warning.message);
    await tick();

    // Act
    await press("Publish anyway");

    // Assert
    expect(startedWith()[1].version).toBe("4");
    expect(startedWith()[2]).toEqual([]);
  });

  it("gives way to a publication that is already running", async () => {
    // Arrange
    checkRun.mockResolvedValue(checking());
    findRunning.mockResolvedValue(run());

    // Act
    await open();

    // Assert
    expect(await screen.findByText("v5 is live")).toBeTruthy();
    expect(checkRun).toHaveBeenCalledOnce();
    expect(start).not.toHaveBeenCalled();
  });

  it("stops when the dialog closes", async () => {
    // Arrange
    checkRun.mockResolvedValue(checking());
    await open();

    // Act
    fireEvent.click(button("Cancel"));
    await act(() => new Promise((resolve) => setTimeout(resolve, 2500)));

    // Assert
    expect(checkRun).toHaveBeenCalledOnce();
  });

  it("does nothing on Publish while a warning is not accepted", async () => {
    // Arrange
    checkRun.mockResolvedValue(checkedRun(warning));
    await open();
    await screen.findByText(warning.message);

    // Act
    await press("Publish anyway");

    // Assert
    expect(start).not.toHaveBeenCalled();
    expect(screen.getByText("Publish this form?")).toBeTruthy();
  });

  it("offers no yes to a warning beside a blocking problem", async () => {
    // Arrange
    const blocker = finding("b", "r", { blocking: true, message: "Broken." });
    checkRun.mockResolvedValue(checkedRun(warning, blocker));

    // Act
    await open();

    // Assert
    await screen.findByText("Broken.");
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(button("Publish anyway").ariaDisabled).toBe("true");
  });

  it("keeps the problems and the focus while it checks again", async () => {
    // Arrange
    let answer = (_: FormPublication) => {};
    checkRun.mockResolvedValueOnce(checkedRun(warning));
    checkRun.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    await open();
    await screen.findByText(warning.message);
    await tick();
    button("Check again").focus();

    // Act
    await press("Check again");
    await press("Check again");

    // Assert
    expect(screen.getByText("Checking the draft…")).toBeTruthy();
    expect(screen.getByText(warning.message)).toBeTruthy();
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(document.activeElement).toBe(button("Check again"));
    expect(checkRun).toHaveBeenCalledTimes(2);
    await act(async () => answer(checkedRun()));
    expect(screen.getByText("No problems found.")).toBeTruthy();
    expect(document.activeElement).toBe(button("Check again"));
  });

  it("keeps the focus while it checks again after no answer", async () => {
    // Arrange
    let answer = (_: FormPublication) => {};
    checkRun.mockRejectedValueOnce(new Response(null, { status: 503 }));
    checkRun.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    await open();
    await screen.findByText("The draft is checked when you publish.");
    const again = button("Check again");
    again.focus();

    // Act
    await press("Check again");

    // Assert
    expect(screen.getByText("Checking the draft…")).toBeTruthy();
    expect(document.activeElement).toBe(again);
    expect(button("Publish").ariaDisabled).not.toBe("true");
    await act(async () => answer(checkedRun()));
    expect(screen.getByText("No problems found.")).toBeTruthy();
    expect(document.activeElement).toBe(again);
  });

  it("can check a draft without problems again", async () => {
    // Arrange
    checkRun.mockResolvedValueOnce(checkedRun());
    checkRun.mockResolvedValueOnce(checkedRun(warning));
    await open();
    await screen.findByText("No problems found.");

    // Act
    await press("Check again");

    // Assert
    expect(await screen.findByText(warning.message)).toBeTruthy();
  });

  it("does not show an answer about a draft that was saved over", async () => {
    // Arrange
    let answer = (_: FormPublication) => {};
    checkRun.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    const save = await open();

    // Act
    save("4");
    await screen.findByText("No problems found.");
    await act(async () => answer(checkedRun(warning)));

    // Assert
    expect(screen.getByText("No problems found.")).toBeTruthy();
    expect(screen.queryByText(warning.message)).toBeNull();
  });

  it("stops reading a check that the server refuses to show", async () => {
    // Arrange
    checkRun.mockResolvedValueOnce(checking());
    checkRun.mockRejectedValue(new Response(null, { status: 403 }));

    // Act
    await open();

    // Assert
    await screen.findByText("The draft is checked when you publish.");
    expect(checkRun).toHaveBeenCalledTimes(2);
  });

  it("does not ask again about accepted warnings on Try again", async () => {
    // Arrange
    checkRun.mockResolvedValue(checkedRun(warning));
    start.mockResolvedValueOnce({ kind: "failed", message: "Down." });
    await open();
    await screen.findByText(warning.message);
    await tick();
    await press("Publish anyway");
    await screen.findByText("The form was not published");

    // Act
    await press("Try again");

    // Assert
    expect(start).toHaveBeenCalledTimes(2);
    expect(startedWith()[2]).toEqual([{ key: "a", reviewToken: "token-a" }]);
  });
});

/** The API's finding about a live form that changed outside the draft: no place, a blank key suffix. */
const liveChanged = (liveHash: string) =>
  finding("draft/live-changed:", "", {
    code: "draft/live-changed",
    message: "The live form was changed outside this draft.",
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

  it("publishes with the yes to the refusal", async () => {
    // Arrange
    refusesOnce();
    await open();
    await press("Publish");
    await screen.findByText(changedLive.message);
    await tick();

    // Act
    await press("Publish anyway");

    // Assert
    await screen.findByText("v5 is live");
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
