import { UnrecognizedActionError } from "next/dist/client/components/unrecognized-action-error";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { publishDraft, type PublishRequest } from "../publish-draft";
import {
  readPublicationAction,
  startPublicationAction,
} from "../publication.action";

vi.mock("../publication.action", () => ({
  readPublicationAction: vi.fn(),
  startPublicationAction: vi.fn(),
}));

const owner = { formId: "42", scope: "designer" };
const start = vi.mocked(startPublicationAction);
const read = vi.mocked(readPublicationAction);
const running = { id: "77", draftVersion: "8", status: "checking" } as never;
const ended = {
  id: "77",
  draftVersion: "8",
  status: "completed",
  completedAt: "2026-12-22T10:00:00Z",
} as never;

/** Runs a publish to its end on a fake clock. */
async function outcomeOf(fields: Partial<PublishRequest> = {}) {
  const outcome = publishDraft({
    owner,
    draft: { version: "8" },
    proofs: [],
    signal: new AbortController().signal,
    ...fields,
  });
  await vi.runAllTimersAsync();
  return outcome;
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers();
  start.mockResolvedValue({ kind: "run", run: running });
  read.mockResolvedValue({ kind: "run", run: ended });
});

describe("publishDraft", () => {
  it("polls every two seconds until the run has ended", async () => {
    // Arrange
    read.mockResolvedValueOnce({ kind: "run", run: running });
    const from = Date.now();

    // Act
    const outcome = await outcomeOf();

    // Assert
    expect(outcome).toEqual({
      kind: "ended",
      run: ended,
      startedHere: true,
    });
    expect(read).toHaveBeenCalledTimes(2);
    expect(Date.now() - from).toBe(4000);
  });

  it("sends only which draft to publish, not its survey", async () => {
    // Arrange
    const draft = {
      version: "0",
      baselineToken: "b",
      contentHash: "h",
      jsonData: "{}",
      recordsSinceSnapshot: 0,
      hasUnpublishedChanges: true,
    };

    // Act
    await outcomeOf({ draft });

    // Assert
    expect(start.mock.calls).toEqual([
      [owner, { version: "0", baselineToken: "b" }, [], undefined],
    ]);
  });

  it("follows the publication that is already running", async () => {
    // Arrange
    start.mockResolvedValue({ kind: "running", id: "76" });

    // Act
    await outcomeOf();

    // Assert
    expect(read).toHaveBeenCalledWith(owner, "76");
    expect(start).toHaveBeenCalledOnce();
  });

  it("sends the same start again after the server's delay, and after a lost reply", async () => {
    // Arrange
    start
      .mockResolvedValueOnce({ kind: "retry", afterSeconds: 7 })
      .mockRejectedValueOnce(new Error("offline"));
    const proofs = [{ key: "k", reviewToken: "t" }];
    const from = Date.now();

    // Act
    const outcome = await outcomeOf({ proofs, note: "n" });

    // Assert
    // The lost start may have made this run.
    expect(outcome).toMatchObject({ kind: "ended", startedHere: false });
    expect(start.mock.calls).toEqual(
      Array.from({ length: 3 }, () => [owner, { version: "8" }, proofs, "n"]),
    );
    expect(Date.now() - from).toBe(7000 + 2000 + 2000);
  });

  it.each([
    ["was not published", "failed", []],
    // The start whose reply was lost may be running.
    ["is not confirmed", "unconfirmed", [new Error("offline")]],
  ])(
    "stops at once when the Hub was updated: the form %s",
    async (_, kind, lost) => {
      // Arrange
      for (const error of lost) start.mockRejectedValueOnce(error);
      start.mockRejectedValue(new UnrecognizedActionError("not found"));

      // Act
      const outcome = await outcomeOf();

      // Assert
      expect(outcome).toMatchObject({ kind, isHubUpdated: true });
      expect(start).toHaveBeenCalledTimes(lost.length + 1);
    },
  );

  it.each([
    ["the Hub was updated", undefined],
    ["the session ended", { kind: "failed", message: "Sign in." } as const],
  ])(
    "does not say it failed when a start may have been taken before %s",
    async (_, reply) => {
      // Arrange
      start.mockResolvedValueOnce({ kind: "retry", mayHaveStarted: true });
      if (reply) start.mockResolvedValue(reply);
      else start.mockRejectedValue(new UnrecognizedActionError("not found"));

      // Act & Assert
      expect(await outcomeOf()).toMatchObject({
        kind: "unconfirmed",
        message: expect.stringMatching(/may still finish/),
      });
    },
  );

  it("says that an earlier start may finish when the draft has moved since", async () => {
    // Arrange
    const head = { version: "9" } as never;
    start
      .mockResolvedValueOnce({ kind: "retry", mayHaveStarted: true })
      .mockResolvedValue({ kind: "stale", head });

    // Act & Assert
    expect(await outcomeOf()).toEqual({ kind: "stale", head, mayFinish: true });
  });

  it("says it failed when every start before the refusal was turned away", async () => {
    // Arrange
    start
      .mockResolvedValueOnce({ kind: "retry", afterSeconds: 1 })
      .mockResolvedValue({ kind: "failed", message: "Sign in." });

    // Act & Assert
    expect(await outcomeOf()).toEqual({ kind: "failed", message: "Sign in." });
  });

  it("stops following when the Hub was updated, and does not say that it failed", async () => {
    // Arrange
    read.mockRejectedValue(new UnrecognizedActionError("not found"));

    // Act
    const outcome = await outcomeOf();

    // Assert
    expect(outcome).toEqual({
      kind: "unconfirmed",
      message: expect.stringMatching(/^The Hub was updated.*may still finish/),
      isHubUpdated: true,
    });
    expect(read).toHaveBeenCalledOnce();
  });

  it("gives up on a form that stays busy", async () => {
    // Arrange
    start.mockResolvedValue({ kind: "retry" });

    // Act
    const outcome = await outcomeOf();

    // Assert
    expect(outcome.kind).toBe("unconfirmed");
    expect(start).toHaveBeenCalledTimes(5);
    expect(read).not.toHaveBeenCalled();
  });

  it("does not call a publication failed when it only lost contact for a while", async () => {
    // Arrange
    read
      .mockResolvedValueOnce({ kind: "unknown" })
      .mockRejectedValueOnce(new Error("offline"));

    // Act & Assert
    expect((await outcomeOf()).kind).toBe("ended");
  });

  it("says it may still finish when contact does not come back", async () => {
    // Arrange
    read.mockResolvedValue({ kind: "unknown" });

    // Act & Assert
    expect(await outcomeOf()).toEqual({
      kind: "unconfirmed",
      message: expect.stringContaining("may still finish"),
    });
  });

  it("stops polling when the designer closes", async () => {
    // Arrange
    read.mockResolvedValue({ kind: "run", run: running });
    const designer = new AbortController();
    const outcome = publishDraft({
      owner,
      draft: { version: "8" },
      proofs: [],
      signal: designer.signal,
    });
    await vi.advanceTimersByTimeAsync(4000);

    // Act
    designer.abort();
    await vi.runAllTimersAsync();
    await outcome;

    // Assert
    expect(read).toHaveBeenCalledTimes(2);
  });
});
