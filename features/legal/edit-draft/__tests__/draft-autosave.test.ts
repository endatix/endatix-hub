import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  AUTOSAVE_DELAY_MS,
  DraftAutosave,
  type SaveDraftOutcome,
} from "../draft-autosave";
import type { LegalDocumentDetail } from "@/lib/endatix-api/legal/types";

function document(
  version: string,
  draftMarkdown: string | null,
): LegalDocumentDetail {
  return {
    kind: "terms",
    version,
    required: false,
    publishedNumber: 0,
    draftMarkdown,
    hasUnpublishedChanges: draftMarkdown !== null,
    current: null,
  };
}

/** A server holding one draft behind If-Match, as `PUT {kind}/draft` answers. */
function fakeServer(initial: LegalDocumentDetail) {
  let stored = initial;
  const writes: Array<{ markdown: string; version: string }> = [];
  const failures: Array<"lost" | "unsent"> = [];
  const save = vi.fn(
    async (markdown: string, version: string): Promise<SaveDraftOutcome> => {
      writes.push({ markdown, version });
      const failure = failures.shift();
      if (failure === "unsent") throw new TypeError("Failed to fetch");
      if (markdown !== stored.draftMarkdown) {
        if (version !== stored.version) {
          return { status: "conflict", document: stored };
        }
        stored = document(String(Number(stored.version) + 1), markdown);
      }
      if (failure === "lost") throw new TypeError("Failed to fetch");
      return { status: "saved", document: stored };
    },
  );
  return {
    save,
    writes,
    failNext: (failure: "lost" | "unsent") => failures.push(failure),
    /** A write that leaves the draft alone, as setting Required does. */
    versionMoves: () => {
      stored = document(
        String(Number(stored.version) + 1),
        stored.draftMarkdown,
      );
    },
    otherAdminSaves: (markdown: string) => {
      stored = document(String(Number(stored.version) + 1), markdown);
    },
    stored: () => stored,
  };
}

const settle = () => vi.advanceTimersByTimeAsync(AUTOSAVE_DELAY_MS);

describe("DraftAutosave", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  function setup(draft: string | null = "Old") {
    const server = fakeServer(document("1", draft));
    const autosave = new DraftAutosave(document("1", draft), server.save);
    return { server, autosave };
  }

  it("saves once, after the admin pauses", async () => {
    const { server, autosave } = setup();

    autosave.edit("N");
    autosave.edit("New");
    expect(autosave.state.status).toBe("unsaved");
    await settle();

    expect(server.writes).toEqual([{ markdown: "New", version: "1" }]);
    expect(autosave.state.status).toBe("saved");
    expect(autosave.state.document.version).toBe("2");
  });

  it("keeps one save in flight and sends the newest text with the new version", async () => {
    const { server, autosave } = setup();
    let release = () => {};
    const answer = server.save.getMockImplementation()!;
    server.save.mockImplementationOnce(async (markdown, version) => {
      await new Promise<void>((resolve) => (release = resolve));
      return answer(markdown, version);
    });

    autosave.edit("A");
    await settle();
    autosave.edit("AB");
    await settle();
    autosave.edit("ABC");
    await settle();
    expect(server.save).toHaveBeenCalledTimes(1);

    release();
    await settle();

    expect(server.writes).toEqual([
      { markdown: "A", version: "1" },
      { markdown: "ABC", version: "2" },
    ]);
    expect(autosave.state.status).toBe("saved");
  });

  it("counts the sent text as saved when the server stores it differently", async () => {
    // Arrange
    const { server, autosave } = setup();
    server.save.mockImplementation(async (markdown, version) =>
      // Bounded so that a resend loop fails the test instead of hanging it.
      Number(version) < 20
        ? {
            status: "saved",
            document: document(
              String(Number(version) + 1),
              markdown.replace("\r\n", "\n"),
            ),
          }
        : { status: "failed", message: "gave up" },
    );

    // Act
    autosave.edit("A\r\nB");
    await settle();
    await settle();

    // Assert
    expect(server.save).toHaveBeenCalledTimes(1);
    expect(autosave.state.status).toBe("saved");
    expect(autosave.hasUnsavedText).toBe(false);
  });

  it("stops resending a save the server keeps refusing", async () => {
    // Arrange
    const { server, autosave } = setup();
    let version = 1;
    server.save.mockImplementation(async () =>
      // Bounded so that a broken cap fails the test instead of hanging it.
      version < 20
        ? { status: "conflict", document: document(String(++version), "Old") }
        : { status: "failed", message: "gave up" },
    );

    // Act
    autosave.edit("A");
    await settle();

    // Assert
    expect(server.save).toHaveBeenCalledTimes(3);
    expect(autosave.state.status).toBe("failed");
    expect(autosave.state.text).toBe("A");
    expect(autosave.hasUnsavedText).toBe(true);
  });

  it("is not a conflict when its own save landed but the answer was lost", async () => {
    const { server, autosave } = setup();
    server.failNext("lost");

    autosave.edit("A");
    await settle();
    expect(autosave.state.status).toBe("failed");
    autosave.edit("AB");
    await settle();

    expect(autosave.state.status).toBe("saved");
    expect(server.stored().draftMarkdown).toBe("AB");
  });

  it("keeps the text while the save cannot be sent, and sends it on retry", async () => {
    const { server, autosave } = setup();
    server.failNext("unsent");

    autosave.edit("Offline edit");
    await settle();
    expect(autosave.state.status).toBe("failed");
    expect(autosave.state.text).toBe("Offline edit");
    autosave.retry();
    await settle();

    expect(autosave.state.status).toBe("saved");
    expect(server.stored().draftMarkdown).toBe("Offline edit");
  });

  it("is not a conflict when the version moved and the draft did not", async () => {
    const { server, autosave } = setup();
    server.versionMoves();

    autosave.edit("Mine");
    await settle();

    expect(autosave.state.status).toBe("saved");
    expect(server.writes).toEqual([
      { markdown: "Mine", version: "1" },
      { markdown: "Mine", version: "2" },
    ]);
  });

  it("stops saving when another admin changed the draft, and keeps the text", async () => {
    const { server, autosave } = setup();
    server.otherAdminSaves("Theirs");

    autosave.edit("Mine");
    await settle();
    autosave.edit("Mine, more");
    await settle();

    expect(autosave.state.status).toBe("conflict");
    expect(autosave.state.text).toBe("Mine, more");
    expect(autosave.state.document.draftMarkdown).toBe("Theirs");
    expect(server.save).toHaveBeenCalledTimes(1);
  });

  it("saves over the version the admin was shown on Keep mine", async () => {
    const { server, autosave } = setup();
    server.otherAdminSaves("Theirs");
    autosave.edit("Mine");
    await settle();

    autosave.keepMine();
    await settle();

    expect(server.stored().draftMarkdown).toBe("Mine");
    expect(autosave.state.status).toBe("saved");
  });

  it("asks again when the draft changes once more before Keep mine", async () => {
    const { server, autosave } = setup();
    server.otherAdminSaves("Theirs");
    autosave.edit("Mine");
    await settle();
    server.otherAdminSaves("Theirs again");

    autosave.keepMine();
    await settle();

    expect(autosave.state.status).toBe("conflict");
    expect(autosave.state.document.draftMarkdown).toBe("Theirs again");
    expect(server.stored().draftMarkdown).toBe("Theirs again");
  });

  it("shows their text on Use their text and keeps the replaced one", async () => {
    const { server, autosave } = setup();
    server.otherAdminSaves("Theirs");
    autosave.edit("Mine");
    await settle();

    autosave.takeTheirs();
    await settle();

    expect(autosave.state.text).toBe("Theirs");
    expect(autosave.state.replacedText).toBe("Mine");
    expect(autosave.state.status).toBe("saved");
    expect(server.save).toHaveBeenCalledTimes(1);
  });

  it("does not send a blank draft, which the API refuses", async () => {
    const { server, autosave } = setup();

    autosave.edit("  \n");
    await settle();

    expect(server.save).not.toHaveBeenCalled();
    expect(autosave.state.status).toBe("blank");
  });

  it("saves at once when the admin leaves", async () => {
    const { server, autosave } = setup();

    autosave.edit("Leaving");
    autosave.flush();
    await vi.advanceTimersByTimeAsync(0);

    expect(server.stored().draftMarkdown).toBe("Leaving");
  });

  it("takes a newer draft from the page only while nothing is unsaved", async () => {
    const { autosave } = setup();

    autosave.observe(document("3", "Newer"));
    expect(autosave.state.text).toBe("Newer");
    autosave.edit("Mine");
    autosave.observe(document("4", "Newest"));
    expect(autosave.state.text).toBe("Mine");
    autosave.observe(document("2", "Older"));

    expect(autosave.state.document.version).toBe("3");
  });

  it("stops offering the replaced text once the admin types again", async () => {
    const { server, autosave } = setup();
    server.otherAdminSaves("Theirs");
    autosave.edit("Mine");
    await settle();
    autosave.takeTheirs();

    autosave.edit("Theirs, and more");

    expect(autosave.state.replacedText).toBeUndefined();
  });

  it("counts a save in flight as unsaved, even when the text was undone", async () => {
    const { server, autosave } = setup();

    autosave.edit("X");
    autosave.flush();
    autosave.edit("Old");

    expect(autosave.hasUnsavedText).toBe(true);
    expect(autosave.state.status).toBe("saving");
    await settle();
    expect(server.stored().draftMarkdown).toBe("Old");
    expect(autosave.state.status).toBe("saved");
  });

  it.each([
    ["  ", "blank"],
    ["Theirs", "saved"],
  ])("leaves no stuck status on Keep mine with %j", async (text, status) => {
    const { server, autosave } = setup();
    server.otherAdminSaves("Theirs");
    autosave.edit("Mine");
    await settle();
    autosave.edit(text);

    autosave.keepMine();
    await settle();

    expect(autosave.state.status).toBe(status);
  });

  it("offers their latest text when it changes again during a conflict", async () => {
    const { server, autosave } = setup();
    server.otherAdminSaves("Theirs");
    autosave.edit("Mine");
    await settle();

    autosave.observe(document("9", "Theirs, later"));
    autosave.takeTheirs();

    expect(autosave.state.text).toBe("Theirs, later");
  });
});
