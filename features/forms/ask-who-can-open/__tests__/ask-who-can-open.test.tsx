import {
  act,
  configure,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { UnrecognizedActionError } from "next/dist/client/components/unrecognized-action-error";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { toast } from "@/components/ui/toast";
import {
  accessTold,
  answerWell,
  findRunning,
  live,
  open,
  openTo,
  owner,
  press,
  read,
  run,
  start,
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
  // As the API does: the form then reads as it was saved.
  save.mockImplementation(async (_, choice) => {
    const limitOnePerUser = !choice.isPublic && !!choice.limitOnePerUser;
    whoCanOpen.mockResolvedValue(
      openTo({ isPublic: choice.isPublic, limitOnePerUser }),
    );
    return { kind: "saved" };
  });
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
    expect(save).toHaveBeenCalledExactlyOnceWith(owner, answer);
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
    expect(save).toHaveBeenCalledExactlyOnceWith(owner, {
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
    expect(save).toHaveBeenCalledExactlyOnceWith(owner, { isPublic: true });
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

  it("shows a choice that arrived although its answer was lost", async () => {
    // Arrange
    save.mockResolvedValueOnce({ kind: "unreachable" });
    await publishFirst();
    whoCanOpen.mockResolvedValue(openTo({ isPublic: true }));
    choose(ANYONE);

    // Act
    await press("Continue");

    // Assert
    await screen.findByText(/^Anyone with the link can open this form/);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(save).toHaveBeenCalledOnce();
  });

  it("does not claim that the form is private on Not now after a lost answer", async () => {
    // Arrange
    save.mockResolvedValueOnce({ kind: "unreachable" });
    await publishFirst();
    whoCanOpen.mockRejectedValue(new Error("offline"));
    choose(ANYONE);
    await press("Continue");

    // Act
    await press("Not now");

    // Assert
    await screen.findByText(/could not check who can open/i);
    expect(screen.queryByText(/^Only people in your organization/)).toBeNull();
  });

  it("says why who can open the form is not shown, until it can be read", async () => {
    // Arrange
    const detail = "You are signed in to another account.";
    whoCanOpen.mockResolvedValue(Response.json({ detail }, { status: 401 }));
    await publish();
    await screen.findByText(detail);
    expect(screen.queryByText(/could not check who can open/i)).toBeNull();
    whoCanOpen.mockResolvedValue(openTo({ isPublic: true }));

    // Act
    await press("Check again");

    // Assert
    await screen.findByText(/^Anyone with the link can open this form/);
    expect(screen.queryByText(detail)).toBeNull();
  });

  it("does not claim it either when the author picked another option first", async () => {
    // Arrange
    save.mockResolvedValueOnce({ kind: "unreachable" });
    await publishFirst();
    whoCanOpen.mockRejectedValueOnce(new Error("offline"));
    choose(ANYONE);
    await press("Continue");
    // The lost choice had arrived.
    whoCanOpen.mockResolvedValue(openTo({ isPublic: true }));
    choose(ORGANIZATION);

    // Act
    await press("Not now");

    // Assert
    await screen.findByText(/^Anyone with the link can open this form/);
    expect(screen.queryByText(/^Only people in your organization/)).toBeNull();
    expect(accessTold).toHaveBeenLastCalledWith(true);
  });

  it.each([
    {
      what: "public form",
      first: () => choose(ANYONE),
      second: () => choose(ORGANIZATION),
      arrived: openTo({ isPublic: true }),
      line: /^Anyone with the link can open this form/,
    },
    {
      what: "limit",
      first: () => {
        choose(ORGANIZATION);
        limit();
      },
      second: () => choose(ANYONE),
      arrived: openTo({ limitOnePerUser: true }),
      line: /^One response per person is on/,
    },
  ])(
    "shows the $what of a lost answer that arrived after the check",
    async ({ first, second, arrived, line }) => {
      // Arrange
      save.mockResolvedValueOnce({ kind: "unreachable" });
      await publishFirst();
      first();
      await press("Continue");
      if (screen.queryByRole("alertdialog")) await press("Enable permanently");
      await screen.findByRole("alert");
      whoCanOpen.mockResolvedValue(arrived);
      second();

      // Act
      await press("Not now");

      // Assert
      await screen.findByText(line);
      expect(accessTold).toHaveBeenLastCalledWith(arrived.access.isPublic);
    },
  );

  it("does not guess the limit when a lost answer may have turned it on", async () => {
    // Arrange
    save.mockResolvedValueOnce({ kind: "unreachable" });
    await publishFirst();
    whoCanOpen.mockRejectedValue(new Error("offline"));
    choose(ORGANIZATION);
    limit();
    await press("Continue");
    await press("Enable permanently");
    await screen.findByRole("alert");
    save.mockResolvedValueOnce({ kind: "saved" });
    limit();

    // Act
    await press("Continue");

    // Assert
    await screen.findByText(/could not check who can open/i);
    // A colleague made it public meanwhile.
    whoCanOpen.mockResolvedValue(
      openTo({ isPublic: true, limitOnePerUser: true }),
    );
    await press("Check again");
    await screen.findByText(/One response per person is on/);
    expect(accessTold).toHaveBeenLastCalledWith(true);
  });

  it("shows a limit that an earlier, lost answer turned on", async () => {
    // Arrange
    save.mockResolvedValueOnce({ kind: "unreachable" });
    await publishFirst();
    whoCanOpen.mockRejectedValueOnce(new Error("offline"));
    choose(ORGANIZATION);
    limit();
    await press("Continue");
    await press("Enable permanently");
    // The API keeps a limit that is on.
    whoCanOpen.mockResolvedValue(openTo({ limitOnePerUser: true }));
    save.mockResolvedValueOnce({ kind: "saved" });
    limit();

    // Act
    await press("Continue");

    // Assert
    expect(save).toHaveBeenLastCalledWith(owner, { isPublic: false });
    await screen.findByText(/One response per person is on/);
  });

  it("does not repeat a choice that was changed after a lost connection", async () => {
    // Arrange
    save.mockResolvedValueOnce({ kind: "unreachable" });
    await publishFirst();
    whoCanOpen.mockRejectedValueOnce(new Error("offline"));
    choose(ORGANIZATION);
    await press("Continue");
    await screen.findByRole("alert");

    // Act
    choose(ANYONE);

    // Assert
    expect(screen.queryByRole("alert")).toBeNull();
    await press("Continue");
    expect(save).toHaveBeenLastCalledWith(owner, { isPublic: true });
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
    expect(save).toHaveBeenLastCalledWith(owner, { isPublic: false });
    await screen.findByText("Share link");
  });

  it("does not offer to go on without the limit once a colleague made the form public", async () => {
    // Arrange
    save.mockResolvedValueOnce({
      kind: "refused",
      message: "4 people have already sent more than one response.",
      peopleWithSeveral: 4,
    });
    await publishFirst();
    whoCanOpen.mockResolvedValue(openTo({ isPublic: true }));
    choose(ORGANIZATION);
    limit();
    await press("Continue");

    // Act
    await press("Enable permanently");

    // Assert
    const alert = within(await screen.findByRole("alert"));
    alert.getByRole("link", { name: "Open responses" });
    expect(
      alert.queryByRole("button", { name: "Continue without the limit" }),
    ).toBeNull();
    await screen.findByText(/^Anyone with the link can open this form/);
  });

  it("sends the choice without the limit again when it did not arrive", async () => {
    // Arrange
    save
      .mockResolvedValueOnce({
        kind: "refused",
        message: "No.",
        peopleWithSeveral: 1,
      })
      .mockResolvedValueOnce({ kind: "unreachable" });
    await publishFirst();
    choose(ORGANIZATION);
    limit();
    await press("Continue");
    await press("Enable permanently");
    whoCanOpen.mockRejectedValueOnce(new Error("offline"));
    await press("Continue without the limit");

    // Act
    await press("Try again");

    // Assert
    expect(save).toHaveBeenCalledTimes(3);
    expect(save).toHaveBeenLastCalledWith(owner, { isPublic: false });
    await screen.findByText("Share link");
  });

  it("saves a confirmed limit once on a double click", async () => {
    // Arrange
    await publishFirst();
    choose(ORGANIZATION);
    limit();
    await press("Continue");
    const yes = button("Enable permanently");

    // Act
    await act(async () => {
      yes.click();
      yes.click();
    });

    // Assert
    expect(save).toHaveBeenCalledOnce();
  });

  it("does not take the second click of a double click on Continue as a yes to the limit", async () => {
    // Arrange
    await publishFirst();
    choose(ORGANIZATION);
    limit();
    await press("Continue");

    // Act
    await act(async () => {
      fireEvent.click(button("Enable permanently"), { detail: 2 });
    });

    // Assert
    expect(save).not.toHaveBeenCalled();
    screen.getByRole("alertdialog");
    await press("Enable permanently");
    expect(save).toHaveBeenCalledOnce();
  });

  it("gives the focus to the title when the answer replaces the question", async () => {
    // Arrange
    await publishFirst();
    choose(ANYONE);

    // Act
    await press("Continue");

    // Assert
    await screen.findByText("Share link");
    expect(document.activeElement).toBe(
      screen.getByRole("heading", { name: "Your form is live" }),
    );
  });

  it("says why a choice was refused when the dialog was closed during the check after it", async () => {
    // Arrange
    save.mockResolvedValueOnce({ kind: "refused", message: "No." });
    await publishFirst();
    let answer = () => {};
    whoCanOpen.mockReturnValueOnce(
      new Promise((resolve) => {
        answer = () => resolve(openTo({}));
      }),
    );
    choose(ANYONE);
    await press("Continue");
    await closeDialog();

    // Act
    await act(async () => answer());

    // Assert
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ description: "No." }),
      ),
    );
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

  const pressEscape = () =>
    act(async () => {
      fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    });
  /** The answer to a choice got lost, and the check after it still read a private form. */
  const loseAnswer = async () => {
    save.mockResolvedValueOnce({ kind: "unreachable" });
    await publishFirst();
    choose(ANYONE);
    await press("Continue");
    await screen.findByRole("alert");
  };

  it.each([
    {
      what: "a public form, by the X",
      leave: closeDialog,
      arrived: openTo({ isPublic: true }),
      description: "Anyone with the link can open this form.",
    },
    {
      what: "a limit, by Escape",
      leave: pressEscape,
      arrived: openTo({ limitOnePerUser: true }),
      description:
        "Only people in your organization can open this form, after they sign in. One response per person is on. It can't be turned off.",
    },
  ])(
    "tells the author and the page what a lost answer made of the form after closing: $what",
    async ({ leave, arrived, description }) => {
      // Arrange
      await loseAnswer();
      whoCanOpen.mockResolvedValue(arrived);

      // Act
      await leave();

      // Assert
      await waitFor(() =>
        expect(toast.info).toHaveBeenCalledExactlyOnceWith({
          title: 'Who can open "City survey" now',
          description,
        }),
      );
      expect(accessTold).toHaveBeenLastCalledWith(arrived.access.isPublic);
      expect(toast.error).not.toHaveBeenCalled();
    },
  );

  it("says so when the form can't be read after closing on a lost answer", async () => {
    // Arrange
    await loseAnswer();
    whoCanOpen.mockRejectedValue(new Error("offline"));

    // Act
    await closeDialog();

    // Assert
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          title: 'We could not confirm who can open "City survey"',
        }),
      ),
    );
  });

  it("says nothing after closing on a lost answer when the form is as last seen", async () => {
    // Arrange
    await loseAnswer();
    whoCanOpen.mockClear();

    // Act
    await closeDialog();

    // Assert
    await waitFor(() => expect(whoCanOpen).toHaveBeenCalledOnce());
    await act(async () => {});
    expect(toast.info).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("reads the form when the answer gets lost after closing", async () => {
    // Arrange
    let answer = (_: { kind: "unreachable" }) => {};
    save.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    await publishFirst();
    choose(ANYONE);
    await press("Continue");
    await closeDialog();
    whoCanOpen.mockResolvedValue(openTo({ isPublic: true }));

    // Act
    await act(async () => answer({ kind: "unreachable" }));

    // Assert
    await waitFor(() => expect(accessTold).toHaveBeenLastCalledWith(true));
    expect(toast.error).not.toHaveBeenCalled();
  });
});

describe("a choice whose answer never comes", () => {
  const wait = (seconds: number) =>
    act(() => vi.advanceTimersByTimeAsync(seconds * 1000));
  /** Sends a choice over a connection that drops without an error; `answer` brings it back. */
  async function chooseWithoutAnswer() {
    let answer = (_: { kind: "saved" }) => {};
    save.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    await publishFirst();
    vi.useFakeTimers({ shouldAdvanceTime: true });
    onTestFinished(() => void vi.useRealTimers());
    choose(ANYONE);
    await press("Continue");
    return () => act(async () => answer({ kind: "saved" }));
  }

  it("can be sent again after a minute, and is not sent by itself", async () => {
    // Arrange
    await chooseWithoutAnswer();

    // Act
    await wait(50);
    expect(screen.queryByRole("alert")).toBeNull();
    await wait(11);

    // Assert
    within(screen.getByRole("alert")).getByText(
      "We could not confirm your choice",
    );
    expect(save).toHaveBeenCalledOnce();
    await press("Try again");
    expect(save).toHaveBeenCalledTimes(2);
    expect(save.mock.calls[1]).toEqual(save.mock.calls[0]);
    await screen.findByText("Share link");
  });

  it("shows what the form reads when it is saved after that", async () => {
    // Arrange
    const answer = await chooseWithoutAnswer();
    await wait(61);
    whoCanOpen.mockResolvedValue(openTo({ isPublic: true }));

    // Act
    await answer();

    // Assert
    screen.getByRole("dialog", { name: "Your form is live" });
    screen.getByText(/^Anyone with the link can open this form/);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(accessTold).toHaveBeenLastCalledWith(true);
    expect(save).toHaveBeenCalledOnce();
  });

  it("is read and told when the author closes after that", async () => {
    // Arrange
    await chooseWithoutAnswer();
    await wait(61);
    whoCanOpen.mockResolvedValue(openTo({ isPublic: true }));

    // Act
    await closeDialog();

    // Assert
    await waitFor(() =>
      expect(toast.info).toHaveBeenCalledExactlyOnceWith({
        title: 'Who can open "City survey" now',
        description: "Anyone with the link can open this form.",
      }),
    );
  });

  it("is told after that when the author closed before", async () => {
    // Arrange
    await chooseWithoutAnswer();
    await closeDialog();
    expect(toast.error).not.toHaveBeenCalled();

    // Act
    await wait(61);

    // Assert
    expect(toast.error).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        title: 'We could not confirm who can open "City survey"',
      }),
    );
    expect(save).toHaveBeenCalledOnce();
  });
});

describe("a first publish with nothing to ask", () => {
  it.each([
    [
      "the form is closed",
      openTo({ isEnabled: false }),
      "This form is closed, so no one can open it.",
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
    expect(screen.queryByText(/could not check who can open/i)).toBeNull();
  });
});

describe("a first publish that was already running", () => {
  /** The page never learns whether its start arrived. */
  async function loseStart() {
    start
      .mockResolvedValueOnce({
        kind: "retry",
        mayHaveStarted: true,
        afterSeconds: 0,
      })
      .mockRejectedValueOnce(new UnrecognizedActionError("gone"));
    await publish();
    await screen.findByText("Publishing is not confirmed");
  }
  async function saysItWithoutQuestion() {
    await screen.findByText(/^Only people in your organization/);
    screen.getByRole("link", { name: "Change who can open it" });
    expect(screen.queryByRole("radio")).toBeNull();
    expect(hasShare()).toBe(false);
  }

  it("does not ask an author who found a colleague's", async () => {
    // Arrange
    findRunning.mockResolvedValue(run({ status: "checking" }));

    // Act
    await open({ isNew: true });

    // Assert
    await saysItWithoutQuestion();
    expect(start).not.toHaveBeenCalled();
  });

  it("does not ask an author whose own start came after a colleague's", async () => {
    // Arrange
    start.mockResolvedValue({ kind: "running", id: "77" });

    // Act
    await publish();

    // Assert
    await saysItWithoutQuestion();
  });

  it("asks an author who finds their own again after its answer was lost", async () => {
    // Arrange
    await loseStart();
    await closeDialog();
    findRunning.mockResolvedValue(run({ status: "checking" }));

    // Act
    await press("Open");

    // Assert
    await screen.findByRole("dialog", { name: QUESTION });
    expect(screen.getAllByRole("radio")).toHaveLength(2);
  });

  it("asks when a repeated start finds the one whose answer was lost", async () => {
    // Arrange
    start
      .mockResolvedValueOnce({
        kind: "retry",
        mayHaveStarted: true,
        afterSeconds: 0,
      })
      .mockResolvedValueOnce({ kind: "running", id: "77" });

    // Act
    await publish();

    // Assert
    await screen.findByRole("dialog", { name: QUESTION });
    expect(screen.getAllByRole("radio")).toHaveLength(2);
  });
});

describe("other publishes", () => {
  it("tell the page what a colleague made of the form", async () => {
    // Arrange
    whoCanOpen.mockResolvedValue(openTo({ isPublic: true }));

    // Act
    await publish(false);

    // Assert
    await screen.findByText(/^Anyone with the link can open this form/);
    expect(accessTold).toHaveBeenLastCalledWith(true);
  });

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

  it("show Share for a form that is closed", async () => {
    // Arrange
    whoCanOpen.mockResolvedValue(openTo({ isEnabled: false }));

    // Act
    await publish(false);

    // Assert
    await screen.findByText("Share link");
    screen.getByText(/^This form is closed/);
    expect(screen.queryByRole("radio")).toBeNull();
  });

  it("asks when work after the first publish did not finish", async () => {
    // Arrange
    read.mockResolvedValue({ kind: "run", run: live({ status: "failed" }) });

    // Act
    await publish();

    // Assert
    await screen.findByRole("dialog", { name: QUESTION });
    expect(screen.getAllByRole("radio")).toHaveLength(2);
  });

  it("never ask after one that is not confirmed", async () => {
    // Arrange
    read.mockRejectedValue(new UnrecognizedActionError("gone"));

    // Act
    await publish();

    // Assert
    await screen.findByText("Publishing is not confirmed");
    expect(whoCanOpen).not.toHaveBeenCalled();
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
  whoCanOpen.mockResolvedValue(openTo({ isPublic: true }));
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
      description: "Anyone with the link can open this form.",
    }),
  );
  expect(save).not.toHaveBeenCalled();
  expect(accessTold).toHaveBeenLastCalledWith(true);
});
