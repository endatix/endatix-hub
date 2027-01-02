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

describe("DraftAutosave beside publish and Required", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  function setup() {
    const server = fakeServer(document("1", "Old"));
    const autosave = new DraftAutosave(document("1", "Old"), server.save);
    return { server, autosave };
  }

  /** A write the test answers when it likes. */
  function pending<T>() {
    let answer!: (value: T) => void;
    const promise = new Promise<T>((resolve) => {
      answer = resolve;
    });
    return { run: vi.fn(() => promise), answer };
  }

  it("settles after the save in flight and the text typed behind it", async () => {
    // Arrange
    const { server, autosave } = setup();
    autosave.edit("First");
    autosave.flush();
    autosave.edit("Second");

    // Act
    const state = await autosave.settle();

    // Assert
    expect(state).toMatchObject({ status: "saved", text: "Second" });
    expect(state.document.version).toBe("3");
    expect(server.stored().draftMarkdown).toBe("Second");
  });

  it("settles as failed when the text cannot be saved", async () => {
    // Arrange
    const { server, autosave } = setup();
    server.failNext("unsent");
    autosave.edit("First");

    // Act
    const state = await autosave.settle();

    // Assert
    expect(state.status).toBe("failed");
  });

  it("settles as blank when there is no text to save", async () => {
    // Arrange
    const { autosave } = setup();
    autosave.edit(" ");

    // Act & Assert
    expect((await autosave.settle()).status).toBe("blank");
  });

  it("writes only once the save in flight has answered", async () => {
    // Arrange
    const { autosave } = setup();
    autosave.edit("First");
    autosave.flush();
    const seen: string[] = [];

    // Act
    await autosave.write(async () => {
      seen.push(autosave.snapshot().document.version);
      return {};
    });

    // Assert
    expect(seen).toEqual(["2"]);
  });

  it("holds text typed during a write and saves it over the new version", async () => {
    // Arrange
    const { server, autosave } = setup();
    const write = pending<{ document: LegalDocumentDetail }>();
    const written = autosave.write(write.run);
    autosave.edit("Typed meanwhile");
    await settle();
    expect(server.save).not.toHaveBeenCalled();

    // Act
    server.versionMoves();
    write.answer({ document: server.stored() });
    await written;
    await settle();

    // Assert
    expect(server.writes).toEqual([
      { markdown: "Typed meanwhile", version: "2" },
    ]);
    expect(autosave.snapshot().status).toBe("saved");
  });

  it("takes the document a write answered with when nothing is unsaved", async () => {
    // Arrange
    const { server, autosave } = setup();
    server.otherAdminSaves("Theirs");

    // Act
    await autosave.write(async () => ({ document: server.stored() }));

    // Assert
    expect(autosave.snapshot()).toMatchObject({
      status: "saved",
      text: "Theirs",
      document: { version: "2" },
    });
  });

  it("shows a conflict when a write answers with another admin's draft", async () => {
    // Arrange
    const { server, autosave } = setup();
    server.otherAdminSaves("Theirs");
    const write = pending<{ document: LegalDocumentDetail }>();
    const written = autosave.write(write.run);
    autosave.edit("Mine");

    // Act
    write.answer({ document: server.stored() });
    await written;
    await settle();

    // Assert
    expect(autosave.snapshot()).toMatchObject({
      status: "conflict",
      text: "Mine",
      document: { draftMarkdown: "Theirs" },
    });
    expect(server.save).not.toHaveBeenCalled();
  });

  it("saves again after a write that threw", async () => {
    // Arrange
    const { server, autosave } = setup();
    const write = autosave.write(async () => {
      throw new TypeError("Failed to fetch");
    });
    await expect(write).rejects.toThrow("Failed to fetch");

    // Act
    autosave.edit("After");
    await settle();

    // Assert
    expect(server.stored().draftMarkdown).toBe("After");
  });
});
