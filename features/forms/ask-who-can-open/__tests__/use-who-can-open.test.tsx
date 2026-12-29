import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { toast } from "@/components/ui/toast";
import { openTo } from "../../publish-form/ui/__tests__/publish-dialog.harness";
import { saveFormAccessAction } from "../save-form-access.action";
import { useFormAccess } from "../use-form-access";
import { useWhoCanOpen } from "../use-who-can-open";
import type {
  AccessChoice,
  SaveAccessReply,
  WhoCanOpen,
} from "../who-can-open";

vi.mock("../../publish-form/publication.action", () => ({
  startPublicationAction: vi.fn(),
  readPublicationAction: vi.fn(),
}));
vi.mock("../save-form-access.action", () => ({
  saveFormAccessAction: vi.fn(),
}));
vi.mock("@/components/ui/toast", () => ({
  toast: { error: vi.fn(), info: vi.fn() },
}));

const onAccess = vi.fn();

const owner = { formId: "42", scope: "designer" };

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal("fetch", async () => Response.json(openTo({})));
});

it.each<[string, SaveAccessReply, string]>([
  ["a refusal", { kind: "refused", message: "No." }, "No."],
  [
    "a lost answer",
    { kind: "unreachable" },
    "The server could not be reached, so your choice may or may not be saved.",
  ],
])(
  "says %s in a message while the dialog is closing",
  async (_, reply, description) => {
    // Arrange
    let answer = () => {};
    vi.mocked(saveFormAccessAction).mockReturnValue(
      new Promise((resolve) => {
        answer = () => resolve(reply);
      }),
    );
    const isShown = { current: true };
    const { result } = renderHook(() =>
      useWhoCanOpen({
        owner,
        formName: "City survey",
        isLive: true,
        isFirst: true,
        canAsk: true,
        isShown,
        access: useFormAccess(owner, onAccess),
      }),
    );
    await waitFor(() => expect(result.current.isAsking).toBe(true));
    act(() => void result.current.save({ isPublic: true }));

    // Act
    // Closed, but its content stays for the exit animation.
    isShown.current = false;
    await act(async () => answer());

    // Assert
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ description }),
      ),
    );
    expect(result.current.problem).toBeUndefined();
  },
);

const PUBLIC: AccessChoice = { isPublic: true };
const PRIVATE: AccessChoice = { isPublic: false };
const LIMITED: AccessChoice = { isPublic: false, limitOnePerUser: true };
const LOST: SaveAccessReply = { kind: "unreachable" };
const REFUSED: SaveAccessReply = { kind: "refused", message: "No." };
const SAVED: SaveAccessReply = { kind: "saved" };

const NOW_PUBLIC = {
  title: 'Who can open "City survey" now',
  description: "Anyone with the link can open this form.",
};
const NOW_LIMITED = {
  title: 'Who can open "City survey" now',
  description:
    "Only people in your organization can open this form, after they sign in. One response per person is on. It can't be turned off.",
};
const NOT_CONFIRMED = {
  title: 'We could not confirm who can open "City survey"',
  description:
    "An answer from the server was lost. The form's settings show who can open it.",
};
const told = () =>
  [
    ...vi.mocked(toast.info).mock.calls,
    ...vi.mocked(toast.error).mock.calls,
  ].map(([message]) => message);

/** `null`: the read fails. */
const reads = (now: WhoCanOpen | null) =>
  vi.stubGlobal("fetch", async () =>
    now ? Response.json(now) : new Response(null, { status: 503 }),
  );

/** The answer to `first` is lost, and the read after it still finds a private form. */
async function loseAnswerTo(first: AccessChoice) {
  const isShown = { current: true };
  const { result, unmount } = renderHook(() =>
    useWhoCanOpen({
      owner,
      formName: "City survey",
      isLive: true,
      isFirst: true,
      canAsk: true,
      isShown,
      access: useFormAccess(owner, onAccess),
    }),
  );
  await waitFor(() => expect(result.current.isAsking).toBe(true));
  vi.mocked(saveFormAccessAction).mockResolvedValueOnce(LOST);
  await act(() => result.current.save(first));
  const sendNext = (choice: AccessChoice) => {
    let answer = (_: SaveAccessReply) => {};
    vi.mocked(saveFormAccessAction).mockReturnValueOnce(
      new Promise((resolve) => (answer = resolve)),
    );
    act(() => void result.current.save(choice));
    return (reply: SaveAccessReply) =>
      act(async () => {
        answer(reply);
        await new Promise((resolve) => setTimeout(resolve, 20));
      });
  };
  const close = () => {
    isShown.current = false;
  };
  return { result, unmount, sendNext, close };
}

it.each([
  {
    what: "a refused choice, on a public form",
    choices: [PUBLIC, LIMITED],
    reply: REFUSED,
    now: openTo(PUBLIC),
    message: NOW_PUBLIC,
  },
  {
    what: "a refused choice, on a form that can't be read",
    choices: [PUBLIC, LIMITED],
    reply: REFUSED,
    now: null,
    message: NOT_CONFIRMED,
  },
  {
    what: "a saved choice, on a form with the limit",
    choices: [LIMITED, PRIVATE],
    reply: SAVED,
    now: openTo(LIMITED),
    message: NOW_LIMITED,
  },
  {
    what: "a saved choice, on a form that can't be read",
    choices: [LIMITED, PRIVATE],
    reply: SAVED,
    now: null,
    message: NOT_CONFIRMED,
  },
  {
    what: "the same choice, refused because it is saved",
    choices: [PUBLIC, PUBLIC],
    reply: REFUSED,
    now: openTo(PUBLIC),
    message: NOW_PUBLIC,
  },
])(
  "after a lost answer, closing during the next choice tells only the last read: $what",
  async ({ choices: [first, second], reply, now, message }) => {
    // Arrange
    const { unmount, sendNext, close } = await loseAnswerTo(first);
    const answer = sendNext(second);
    close();
    unmount();
    reads(now);

    // Act
    await answer(reply);

    // Assert
    expect(told()).toEqual([message]);
  },
);

it("tells it once when the second answer is lost too while the dialog is closing", async () => {
  // Arrange
  const { unmount, sendNext, close } = await loseAnswerTo(PUBLIC);
  const answer = sendNext(PUBLIC);
  close();
  reads(null);

  // Act
  await answer(LOST);
  unmount();
  await act(() => new Promise((resolve) => setTimeout(resolve, 20)));

  // Assert
  expect(told()).toEqual([NOT_CONFIRMED]);
});

it("does not say that a choice was not saved when the form is as chosen", async () => {
  // Arrange
  const { result, sendNext } = await loseAnswerTo(PUBLIC);
  const answer = sendNext(PUBLIC);
  reads(openTo(PUBLIC));

  // Act
  await answer(REFUSED);

  // Assert
  expect(result.current.problem).toBeUndefined();
  expect(result.current.isAsking).toBe(false);
  expect(result.current.known?.access.isPublic).toBe(true);
});

it("says after closing why the form could not be read", async () => {
  // Arrange
  const { unmount, sendNext, close } = await loseAnswerTo(PUBLIC);
  const answer = sendNext(LIMITED);
  close();
  unmount();
  const detail = "You are signed in to another account.";
  vi.stubGlobal("fetch", async () =>
    Response.json({ detail }, { status: 401 }),
  );

  // Act
  await answer(REFUSED);

  // Assert
  expect(told()).toEqual([{ ...NOT_CONFIRMED, description: detail }]);
});
