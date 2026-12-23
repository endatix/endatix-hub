import {
  act,
  configure,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { UnrecognizedActionError } from "next/dist/client/components/unrecognized-action-error";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "@/components/ui/toast";
import {
  answerWell,
  live,
  open,
  openTo,
  press,
  read,
  run,
  whoCanOpen,
} from "../../publish-form/ui/__tests__/publish-dialog.harness";
import { saveFormAccessAction } from "../save-form-access.action";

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

configure({ asyncUtilTimeout: 6000 });

const save = vi.mocked(saveFormAccessAction);
const QUESTION = "Your form is live. Who can open it?";
const ANYONE = /^Anyone with the link/;
const ORGANIZATION = /^Only people in your organization, after they sign in/;
const LIMIT = /^One response per person/;

const button = (name: string) => screen.getByRole("button", { name });
const choose = (name: RegExp) =>
  fireEvent.click(screen.getByRole("radio", { name }));
const limit = () =>
  fireEvent.click(screen.getByRole("checkbox", { name: LIMIT }));
/** By the X: while publishing the dialog has a Close button too. */
const closeDialog = () =>
  act(async () => {
    fireEvent.click(screen.getAllByRole("button", { name: "Close" })[0]);
  });
const hasShare = () => screen.queryByText("Share link") !== null;

async function publish(isNew = true) {
  await open({ isNew });
  await press("Publish");
}
async function publishFirst() {
  await publish();
  await screen.findByRole("dialog", { name: QUESTION });
}

beforeEach(() => {
  answerWell();
  save.mockResolvedValue({ kind: "saved" });
});

describe("asking who can open a form after its first publish", () => {
  it("asks with nothing selected, and saves nothing by itself", async () => {
    // Arrange & Act
    await publishFirst();

    // Assert
    for (const option of screen.getAllByRole("radio"))
      expect(option.getAttribute("aria-checked")).toBe("false");
    expect(button("Continue").hasAttribute("disabled")).toBe(true);
    expect(hasShare()).toBe(false);
    choose(ANYONE);
    choose(ORGANIZATION);
    limit();
    expect(save).not.toHaveBeenCalled();
  });

  it.each([
    [ANYONE, { isPublic: true }, /^Anyone with the link can open this form/],
    [
      ORGANIZATION,
      { isPublic: false },
      /^Only people in your organization can open this form/,
    ],
  ])("saves %s on Continue, then shares", async (option, answer, line) => {
    // Arrange
    await publishFirst();

    // Act
    choose(option);
    await press("Continue");

    // Assert
    expect(save).toHaveBeenCalledExactlyOnceWith("42", answer);
    const dialog = within(
      await screen.findByRole("dialog", { name: "Your form is live" }),
    );
    dialog.getByText("Share link");
    dialog.getByText(line);
    dialog.getByRole("button", { name: "Done" });
  });

  it("asks before the limit, which is permanent, and keeps the choices on Cancel", async () => {
    // Arrange
    await publishFirst();
    choose(ORGANIZATION);
    limit();
    await press("Continue");
    screen.getByRole("alertdialog", { name: /one response per person/i });

    // Act
    await press("Cancel");

    // Assert
    expect(save).not.toHaveBeenCalled();
    expect(
      screen
        .getByRole("checkbox", { name: LIMIT })
        .getAttribute("aria-checked"),
    ).toBe("true");
    await press("Continue");
    await press("Enable permanently");
    expect(save).toHaveBeenCalledExactlyOnceWith("42", {
      isPublic: false,
      limitOnePerUser: true,
    });
    await screen.findByText("Share link");
    screen.getByText(/One response per person is on/);
  });

  it("offers the limit for people in the organization only", async () => {
    // Arrange
    await publishFirst();
    choose(ORGANIZATION);
    limit();

    // Act
    choose(ANYONE);

    // Assert
    expect(screen.queryByRole("checkbox", { name: LIMIT })).toBeNull();
    await press("Continue");
    expect(save).toHaveBeenCalledExactlyOnceWith("42", { isPublic: true });
  });

  it("keeps the form private on Not now, and shares", async () => {
    // Arrange
    await publishFirst();
    choose(ANYONE);

    // Act
    await press("Not now");

    // Assert
    expect(save).not.toHaveBeenCalled();
    screen.getByRole("dialog", { name: "Your form is live" });
    screen.getByText("Share link");
    screen.getByText(/^Only people in your organization can open this form/);
  });

  it.each([
    ["the server failed", async () => ({ kind: "unreachable" }) as const],
    ["the connection was lost", () => Promise.reject(new TypeError("fetch"))],
  ])("sends the same choice again when %s", async (_, answer) => {
    // Arrange
    save.mockImplementationOnce(answer);
    await publishFirst();
    choose(ORGANIZATION);
    limit();
    await press("Continue");
    await press("Enable permanently");
    await screen.findByRole("alert");

    // Act
    await press("Try again");

    // Assert
    expect(save).toHaveBeenCalledTimes(2);
    expect(save.mock.calls[1]).toEqual(save.mock.calls[0]);
    await screen.findByText("Share link");
  });

  it("does not repeat a choice that was changed after a lost connection", async () => {
    // Arrange
    save.mockResolvedValueOnce({ kind: "unreachable" });
    await publishFirst();
    choose(ORGANIZATION);
    await press("Continue");

    // Act
    choose(ANYONE);

    // Assert
    expect(screen.queryByRole("alert")).toBeNull();
    await press("Continue");
    expect(save).toHaveBeenLastCalledWith("42", { isPublic: true });
  });

  it("says why a choice was refused, and asks again with nothing selected", async () => {
    // Arrange
    const message = "The form changed while it was being saved.";
    save.mockResolvedValueOnce({ kind: "refused", message });
    await publishFirst();
    choose(ANYONE);

    // Act
    await press("Continue");

    // Assert
    expect(screen.getByRole("alert").textContent).toContain(message);
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    expect(whoCanOpen).toHaveBeenCalledTimes(2);
    for (const option of screen.getAllByRole("radio"))
      expect(option.getAttribute("aria-checked")).toBe("false");
    choose(ANYONE);
    await press("Continue");
    await screen.findByText("Share link");
  });

  it("stops asking when the refusal comes from a limit someone else turned on", async () => {
    // Arrange
    save.mockResolvedValueOnce({ kind: "refused", message: "It is limited." });
    await publishFirst();
    whoCanOpen.mockResolvedValue(openTo({ limitOnePerUser: true }));
    choose(ANYONE);

    // Act
    await press("Continue");

    // Assert
    expect(screen.queryByRole("radio", { name: ANYONE })).toBeNull();
    screen.getByText("It is limited.");
    screen.getByText(/One response per person is on/);
    screen.getByText("Share link");
  });

  it("says how many people responded more than once, and goes on without the limit", async () => {
    // Arrange
    save.mockResolvedValueOnce({
      kind: "refused",
      message: "4 people have already sent more than one response.",
      peopleWithSeveral: 4,
    });
    await publishFirst();
    choose(ORGANIZATION);
    limit();
    await press("Continue");
    await press("Enable permanently");
    const alert = within(await screen.findByRole("alert"));
    alert.getByText(/4 people/);
    expect(
      alert.getByRole("link", { name: "Open responses" }).getAttribute("href"),
    ).toBe("/forms/42/submissions");

    // Act
    await press("Continue without the limit");

    // Assert
    expect(save).toHaveBeenLastCalledWith("42", { isPublic: false });
    await screen.findByText("Share link");
  });

  it("says that a page older than the Hub needs a reload", async () => {
    // Arrange
    save.mockRejectedValueOnce(new UnrecognizedActionError("gone"));
    await publishFirst();
    choose(ANYONE);

    // Act
    await press("Continue");

    // Assert
    screen.getByText(/The Hub was updated/);
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });

  it("says so when the dialog was closed before a choice failed to save", async () => {
    // Arrange
    let answer = (_: { kind: "unreachable" }) => {};
    save.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    await publishFirst();
    choose(ANYONE);
    await press("Continue");
    await closeDialog();

    // Act
    await act(async () => answer({ kind: "unreachable" }));

    // Assert
    expect(toast.error).toHaveBeenCalledOnce();
  });
});

describe("a first publish with nothing to ask", () => {
  it.each([
    [
      "the form is off",
      openTo({ isEnabled: false }),
      "This form is off, so no one can open it.",
    ],
    [
      "the form is public",
      openTo({ isPublic: true }),
      "Anyone with the link can open this form.",
    ],
    [
      "the limit is on",
      openTo({ limitOnePerUser: true }),
      "Only people in your organization can open this form, after they sign in.",
    ],
    [
      "the author may only publish",
      { ...openTo({}), settingsHref: undefined },
      "Only people in your organization can open this form, after they sign in.",
    ],
  ])("says who can open it and shares, when %s", async (_, answer, line) => {
    // Arrange
    whoCanOpen.mockResolvedValue(answer);

    // Act
    await publish();

    // Assert
    await screen.findByText("Share link");
    screen.getByRole("dialog", { name: "Your form is live" });
    screen.getByText(line, { exact: false });
    expect(screen.queryByRole("radio", { name: ANYONE })).toBeNull();
    expect(
      screen.queryByRole("link", { name: "Change who can open it" }) !== null,
    ).toBe(!!answer.settingsHref);
  });

  it("checks again when it could not read who can open the form", async () => {
    // Arrange
    whoCanOpen.mockRejectedValueOnce(new Error("offline"));
    await publish();
    await screen.findByText(/could not check who can open/i);

    // Act
    await press("Check again");

    // Assert
    await screen.findByRole("dialog", { name: QUESTION });
  });
});

describe("other publishes", () => {
  it("say who can open the form, without a question", async () => {
    // Arrange & Act
    await publish(false);

    // Assert
    await screen.findByText(/^Only people in your organization/);
    screen.getByRole("dialog", { name: "v5 is live" });
    screen.getByRole("link", { name: "Change who can open it" });
    expect(screen.queryByRole("radio")).toBeNull();
    expect(hasShare()).toBe(false);
  });

  it("show Share for a form that is off", async () => {
    // Arrange
    whoCanOpen.mockResolvedValue(openTo({ isEnabled: false }));

    // Act
    await publish(false);

    // Assert
    await screen.findByText("Share link");
    screen.getByText(/^This form is off/);
  });

  it.each([
    ["failed", run({ status: "failed", completedAt: "x" })],
    ["was overtaken", live({ draftVersion: "9" })],
  ])("never ask after one that %s", async (_, ended) => {
    // Arrange
    read.mockResolvedValue({ kind: "run", run: ended });

    // Act
    await publish();

    // Assert
    await screen.findByText(/not published/);
    expect(whoCanOpen).not.toHaveBeenCalled();
    expect(screen.queryByRole("radio")).toBeNull();
  });
});

it("says in the message who can open the form when the dialog was closed", async () => {
  // Arrange
  let end = () => {};
  read.mockReturnValueOnce(
    new Promise((resolve) => {
      end = () => resolve({ kind: "run", run: live() });
    }),
  );
  await publish();
  await closeDialog();

  // Act
  await act(async () => end());

  // Assert
  await waitFor(() =>
    expect(toast.success).toHaveBeenCalledWith({
      title: "Your form is live",
      description:
        "Only people in your organization can open this form, after they sign in.",
    }),
  );
  expect(save).not.toHaveBeenCalled();
});
