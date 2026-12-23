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
    expect(bodies()).toEqual([{ version: "3" }]);
    expect(button("Publish").disabled).toBe(false);
  });

  it("shows a warning in place, and publishes with the yes to it", async () => {
    // Arrange
    checkRun.mockResolvedValue(checkedRun(warning));
    await open();
    await screen.findByText(warning.message);
    expect(screen.getByText("Publish this form?")).toBeTruthy();
    expect(button("Publish anyway").disabled).toBe(true);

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
    expect(button("Publish").disabled).toBe(true);

    // Act
    await press("Check again");

    // Assert
    await screen.findByText("No problems found.");
    expect(bodies()).toEqual([
      { version: "3" },
      { version: "3", refresh: true },
    ]);
    expect(button("Publish").disabled).toBe(false);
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

  it("starts a failed check again, once", async () => {
    // Arrange
    checkRun.mockResolvedValue(
      run({ status: "failed", completedAt: "2026-12-22T10:00:02Z" }),
    );

    // Act
    await open();

    // Assert
    await screen.findByText("The draft is checked when you publish.");
    expect(bodies()).toEqual([
      { version: "3" },
      { version: "3", refresh: true },
    ]);
    expect(button("Publish").disabled).toBe(false);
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
    expect(button("Publish").disabled).toBe(false);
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
      expect(bodies()).toEqual([{ version: "3" }, { version: "4" }]),
    );
    await screen.findByText(warning.message);
    expect(screen.getByRole("checkbox").ariaChecked).toBe("false");
    expect(button("Publish anyway").disabled).toBe(true);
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
});
