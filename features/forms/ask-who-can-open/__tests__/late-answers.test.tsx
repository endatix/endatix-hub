import {
  act,
  cleanup,
  configure,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, expect, it, onTestFinished, vi } from "vitest";
import { toast } from "@/components/ui/toast";
import {
  accessTold,
  answerWell,
  open,
  openTo,
  press,
  whoCanOpen,
} from "../../publish-form/ui/__tests__/publish-dialog.harness";
import { saveFormAccessAction } from "../save-form-access.action";
import type { AccessChoice, SaveAccessReply } from "../who-can-open";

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
const LIVE = "Your form is live";
const ANYONE = /^Anyone with the link/;
const ORGANIZATION = /^Only people in your organization, after they sign in/;
const PUBLIC_LINE = /^Anyone with the link can open this form/;
const PRIVATE_LINE = /^Only people in your organization can open this form/;
const SAVED: SaveAccessReply = { kind: "saved" };
const LOST: SaveAccessReply = { kind: "unreachable" };
const REFUSED: SaveAccessReply = { kind: "refused", message: "No." };
const NOT_CONFIRMED = expect.objectContaining({
  title: 'We could not confirm who can open "City survey"',
});
const nowReads = (description: RegExp) => ({
  title: 'Who can open "City survey" now',
  description: expect.stringMatching(description),
});

/** Every call waits until the test answers it: `calls[0]` is the first. */
let calls: ((reply: SaveAccessReply) => Promise<void>)[];

beforeEach(() => {
  answerWell();
  calls = [];
  save.mockImplementation(
    () =>
      new Promise((resolve) => {
        calls.push((reply) => act(async () => resolve(reply)));
      }),
  );
});

const wait = (seconds: number) =>
  act(() => vi.advanceTimersByTimeAsync(seconds * 1000));
const choose = (name: RegExp) =>
  fireEvent.click(screen.getByRole("radio", { name }));
const closeDialog = () =>
  act(async () => {
    fireEvent.click(screen.getAllByRole("button", { name: "Close" })[0]);
  });
const formIs = (access: AccessChoice) =>
  whoCanOpen.mockResolvedValue(openTo(access));

async function ask() {
  await open({ isNew: true });
  await press("Publish");
  await screen.findByRole("dialog", { name: QUESTION });
  vi.useFakeTimers({ shouldAdvanceTime: true });
  onTestFinished(() => void vi.useRealTimers());
}
/** The browser stops waiting for the answer to `option`. */
async function giveUpOn(option: RegExp) {
  choose(option);
  await press("Continue");
  await wait(61);
}
/** The same, while the form can't be read: a private form would look as chosen. */
async function giveUpOnOrganizationUnread() {
  whoCanOpen.mockRejectedValue(new Error("offline"));
  await giveUpOn(ORGANIZATION);
  screen.getByRole("alert");
  formIs({ isPublic: false });
}

it("corrects the page and tells the author when a choice is saved after closing", async () => {
  // Arrange
  await ask();
  choose(ANYONE);
  await press("Continue");
  await closeDialog();
  await wait(61);
  expect(toast.error).toHaveBeenCalledExactlyOnceWith(NOT_CONFIRMED);
  formIs({ isPublic: true });

  // Act
  await calls[0](SAVED);

  // Assert
  expect(accessTold).toHaveBeenLastCalledWith(true);
  expect(toast.info).toHaveBeenCalledExactlyOnceWith(nowReads(PUBLIC_LINE));
  expect(save).toHaveBeenCalledOnce();
});

it("shows what a retry made of the form after Not now, when it was sent only then", async () => {
  // Arrange
  // As Next does it: a server action waits for the one before it.
  let previous: Promise<unknown> = Promise.resolve();
  const sent: AccessChoice[] = [];
  let failFirst = () => {};
  save.mockImplementation((_, choice) => {
    const mine = previous.then(async () => {
      sent.push(choice);
      if (sent.length === 1)
        await new Promise((_, reject) => {
          failFirst = () => reject(new TypeError("fetch"));
        });
      formIs(choice);
      return SAVED;
    });
    previous = mine.catch(() => {});
    return mine;
  });
  await ask();
  await giveUpOn(ANYONE);
  await press("Try again");
  await wait(61);
  await press("Not now");
  screen.getByText(PRIVATE_LINE);
  expect(sent).toHaveLength(1);

  // Act
  await act(async () => failFirst());

  // Assert
  await screen.findByText(PUBLIC_LINE);
  expect(accessTold).toHaveBeenLastCalledWith(true);
  expect(sent).toHaveLength(2);
  expect(screen.queryByRole("radio")).toBeNull();
});

it.each([
  { order: "as sent", answered: [0, 1] },
  { order: "the other way round", answered: [1, 0] },
])(
  "shows what the form reads after two late answers, $order",
  async ({ answered: [first, second] }) => {
    // Arrange
    await ask();
    await giveUpOn(ANYONE);
    await giveUpOn(ORGANIZATION);

    // Act
    formIs({ isPublic: first === 0 });
    await calls[first](SAVED);

    // Assert
    screen.getByText(first === 0 ? PUBLIC_LINE : PRIVATE_LINE);
    expect(accessTold).toHaveBeenLastCalledWith(first === 0);

    // Act
    formIs({ isPublic: second === 0 });
    await calls[second](SAVED);

    // Assert
    screen.getByRole("dialog", { name: LIVE });
    screen.getByText(second === 0 ? PUBLIC_LINE : PRIVATE_LINE);
    expect(accessTold).toHaveBeenLastCalledWith(second === 0);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(save).toHaveBeenCalledTimes(2);
  },
);

it("does not take a late answer for the newer choice when the form can't be read", async () => {
  // Arrange
  await ask();
  await giveUpOn(ANYONE);
  await giveUpOn(ORGANIZATION);
  whoCanOpen.mockRejectedValue(new Error("offline"));
  accessTold.mockClear();

  // Act
  await calls[0](SAVED);

  // Assert
  expect(accessTold).not.toHaveBeenCalled();
  expect(screen.queryByText(PUBLIC_LINE)).toBeNull();
  expect(screen.queryByText(PRIVATE_LINE)).toBeNull();
});

it("tells the author who has left the page", async () => {
  // Arrange
  await ask();
  await giveUpOn(ANYONE);
  cleanup();
  await act(async () => {});
  formIs({ isPublic: true });

  // Act
  await calls[0](SAVED);

  // Assert
  expect(toast.info).toHaveBeenCalledExactlyOnceWith(nowReads(PUBLIC_LINE));
});

it("ends the question when the choice that was not confirmed is saved", async () => {
  // Arrange
  await ask();
  await giveUpOnOrganizationUnread();

  // Act
  await calls[0](SAVED);

  // Assert
  screen.getByRole("dialog", { name: LIVE });
  screen.getByText(PRIVATE_LINE);
  expect(screen.queryByRole("alert")).toBeNull();
});

it("keeps the question for an author who has picked another answer", async () => {
  // Arrange
  await ask();
  await giveUpOnOrganizationUnread();
  choose(ANYONE);

  // Act
  await calls[0](SAVED);

  // Assert
  screen.getByRole("dialog", { name: QUESTION });
  expect(
    screen.getByRole("radio", { name: ANYONE }).getAttribute("aria-checked"),
  ).toBe("true");
  expect(save).toHaveBeenCalledOnce();
});

it("does not take a newer choice from the author while it is being saved", async () => {
  // Arrange
  await ask();
  await giveUpOn(ANYONE);
  choose(ORGANIZATION);
  await press("Continue");
  formIs({ isPublic: true });

  // Act
  await calls[0](SAVED);

  // Assert
  screen.getByRole("dialog", { name: QUESTION });
  expect(accessTold).toHaveBeenLastCalledWith(true);
  formIs({ isPublic: false });
  await calls[1](SAVED);
  screen.getByText(PRIVATE_LINE);
  expect(accessTold).toHaveBeenLastCalledWith(false);
});

it("says why a choice that was not confirmed was refused", async () => {
  // Arrange
  await ask();
  await giveUpOn(ANYONE);

  // Act
  await calls[0](REFUSED);

  // Assert
  const alert = within(screen.getByRole("alert"));
  alert.getByText("Your choice was not saved");
  alert.getByText("No.");
  screen.getByRole("dialog", { name: QUESTION });
  screen.getByRole("button", { name: "Continue" });
  expect(save).toHaveBeenCalledOnce();
});

it("leaves the offer to try again after a late failure", async () => {
  // Arrange
  await ask();
  await giveUpOn(ANYONE);

  // Act
  await calls[0](LOST);

  // Assert
  screen.getByText("We could not confirm your choice");
  screen.getByRole("button", { name: "Try again" });
  expect(save).toHaveBeenCalledOnce();
});

it.each([
  ["a refusal", REFUSED],
  ["a failure", LOST],
])("says nothing about %s after Not now", async (_, reply) => {
  // Arrange
  await ask();
  await giveUpOn(ANYONE);
  await press("Not now");

  // Act
  await calls[0](reply);

  // Assert
  screen.getByText(PRIVATE_LINE);
  expect(screen.queryByRole("alert")).toBeNull();
  expect(screen.queryByRole("radio")).toBeNull();
});

it("says on closing after Not now that a choice is still not confirmed, and then what came of it", async () => {
  // Arrange
  await ask();
  await giveUpOn(ANYONE);
  await press("Not now");
  screen.getByText(PRIVATE_LINE);

  // Act
  await closeDialog();

  // Assert
  await waitFor(() =>
    expect(toast.error).toHaveBeenCalledExactlyOnceWith(NOT_CONFIRMED),
  );
  formIs({ isPublic: true });
  await calls[0](SAVED);
  expect(toast.info).toHaveBeenCalledExactlyOnceWith(nowReads(PUBLIC_LINE));
  expect(toast.error).toHaveBeenCalledOnce();
});

it("tells the same thing once when two choices are saved after closing", async () => {
  // Arrange
  await ask();
  await giveUpOn(ANYONE);
  await press("Try again");
  await closeDialog();
  await wait(61);
  expect(toast.error).toHaveBeenCalledExactlyOnceWith(NOT_CONFIRMED);
  formIs({ isPublic: true });

  // Act
  await calls[0](SAVED);
  await calls[1](SAVED);

  // Assert
  expect(toast.info).toHaveBeenCalledExactlyOnceWith(nowReads(PUBLIC_LINE));
  expect(toast.error).toHaveBeenCalledOnce();
});
