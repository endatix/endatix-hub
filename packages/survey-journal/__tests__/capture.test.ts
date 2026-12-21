// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  JOURNAL_VERSION,
  JournalOp,
  JournalRecorder,
  type IJournalRecord,
} from "survey-creator-core/collaboration";
import { captureJournal } from "../capture";
import {
  creatorWith,
  disposeCreators,
  expectReplayMatches,
  onePage,
  ops,
  record,
  seqs,
} from "./capture-kit";

afterEach(() => {
  vi.restoreAllMocks();
  disposeCreators();
});

describe("batches", () => {
  it("emits one batch per microtask with the creator's document", async () => {
    // Arrange
    const { creator, base } = creatorWith(onePage);
    const { emissions, records, detach } = record(creator);

    // Act
    creator.survey.title = "Hello";
    creator.survey.getQuestionByName("q").name = "renamed";
    await Promise.resolve();

    // Assert
    expect(emissions).toHaveLength(1);
    expect(emissions[0].jsonData).toBe(JSON.stringify(creator.JSON));
    expectReplayMatches(base, records(), creator);
    detach();
  });

  it("keeps a failed batch and delivers it with the next change", async () => {
    // Arrange
    const { creator, base } = creatorWith(onePage);
    const delivered: IJournalRecord[][] = [];
    const onRecord = vi
      .fn()
      .mockImplementationOnce(() => {
        throw new Error("store offline");
      })
      .mockImplementation((records) => delivered.push(records));
    const { detach } = captureJournal(creator, onRecord);

    // Act
    creator.survey.title = "First";
    await Promise.resolve();
    creator.survey.getQuestionByName("q").name = "renamed";
    await Promise.resolve();

    // Assert
    expect(onRecord).toHaveBeenCalledTimes(2);
    expect(delivered).toHaveLength(1);
    expect(seqs(delivered[0])).toEqual([1, 2]);
    expectReplayMatches(base, delivered[0], creator);
    detach();
  });
});

describe("seq", () => {
  it("replaces a pending record the recorder rewrites", () => {
    // Arrange
    const { creator, base } = creatorWith(onePage);
    const question = creator.survey.getQuestionByName("q");
    const { records, detach } = record(creator);

    // Act
    question.title = "First";
    question.title = "Second";
    detach();
    const atDetach = JSON.stringify(creator.JSON);
    question.title = "Third";

    // Assert
    expect(
      records().map((r) => ({
        seq: r.seq,
        value: "value" in r.payload && r.payload.value,
      })),
    ).toEqual([{ seq: 1, value: "Second" }]);
    expectReplayMatches(base, records(), atDetach);
  });

  it("starts a new record after a flush instead of rewriting a delivered one", async () => {
    // Arrange
    const { creator, base } = creatorWith(onePage);
    const question = creator.survey.getQuestionByName("q");
    const { records, detach } = record(creator);

    // Act
    question.title = "First";
    await Promise.resolve();
    question.title = "Second";
    detach();

    // Assert
    expect(seqs(records())).toEqual([1, 2]);
    expectReplayMatches(base, records(), creator);
  });

  it("emits a toolbox add once", () => {
    // Arrange
    const { creator, base } = creatorWith(onePage);
    const { records, detach } = record(creator);

    // Act
    creator.clickToolboxItem({ type: "text" });
    detach();

    // Assert
    expect(seqs(records())).toEqual([1]);
    expectReplayMatches(base, records(), creator);
  });

  it("emits a move between pages once, as the merged record", () => {
    // Arrange
    const { creator, base } = creatorWith({
      pages: [
        { name: "p1", elements: [{ type: "text", name: "q" }] },
        { name: "p2", elements: [{ type: "text", name: "other" }] },
      ],
    });
    const { records, detach } = record(creator);
    const question = creator.survey.getQuestionByName("q");

    // Act
    creator.startUndoRedoTransaction("drag");
    creator.survey.pages[1].addElement(question);
    creator.stopUndoRedoTransaction();
    detach();

    // Assert
    expect(ops(records())).toEqual([JournalOp.ElementMoved]);
    expect(seqs(records())).toEqual([1]);
    expectReplayMatches(base, records(), creator);
  });

  it("continues from the last stored seq when attached again", () => {
    // Arrange
    const { creator, base } = creatorWith(onePage);
    const first = record(creator);
    creator.survey.title = "First";
    first.detach();

    // Act
    const second = record(creator, { startSeq: 1 });
    creator.survey.getQuestionByName("q").name = "renamed";
    second.detach();

    // Assert
    const all = [...first.records(), ...second.records()];
    expect(seqs(all)).toEqual([1, 2]);
    expectReplayMatches(base, all, creator);
  });
});

describe("whole-document changes", () => {
  it("falls back to a snapshot on a same-position choice drop and records the following edit", () => {
    // Arrange
    const { creator, base } = creatorWith({
      elements: [{ type: "radiogroup", name: "q", choices: ["a", "b"] }],
    });
    const { records, detach } = record(creator);
    const choices = creator.survey.getQuestionByName("q").choices;

    // Act
    creator.startUndoRedoTransaction("drag");
    const [choice] = choices.splice(1, 1);
    choices.splice(1, 0, choice);
    creator.stopUndoRedoTransaction();
    creator.survey.title = "Still editable";
    detach();

    // Assert
    expect(JOURNAL_VERSION).toBe(1);
    expect(ops(records())).toEqual([
      JournalOp.FullSnapshot,
      JournalOp.PropertyChanged,
    ]);
    expectReplayMatches(base, records(), creator);
  });

  it("records a JSON tab edit as a snapshot, so later designer edits replay", () => {
    // Arrange
    const { creator, base } = creatorWith(onePage);
    const { records, detach } = record(creator);

    // Act
    creator.JSON = {
      pages: [{ name: "p", elements: [{ type: "text", name: "typed" }] }],
    };
    creator.setModified({ type: "JSON_EDITOR" });
    creator.survey.getQuestionByName("typed").name = "renamed";
    detach();

    // Assert
    expect(ops(records())).toEqual([
      JournalOp.FullSnapshot,
      JournalOp.PropertyChanged,
    ]);
    expectReplayMatches(base, records(), creator);
  });

  it("records an assignment to creator.JSON through snapshot()", () => {
    // Arrange
    const { creator, base } = creatorWith(onePage);
    const { emissions, records, snapshot, detach } = record(creator);

    // Act
    creator.JSON = { title: "Loaded", elements: [{ type: "text", name: "x" }] };
    snapshot();
    const delivered = emissions.length;
    creator.survey.title = "Edited";
    detach();

    // Assert
    expect(delivered).toBe(1);
    expect(ops(records())).toEqual([
      JournalOp.FullSnapshot,
      JournalOp.PropertyChanged,
    ]);
    expectReplayMatches(base, records(), creator);
  });
});

describe("detach", () => {
  it("stops recording even when the last delivery throws, and runs once", async () => {
    // Arrange
    const { creator } = creatorWith(onePage);
    const onRecord = vi.fn(() => {
      throw new Error("store offline");
    });
    const capture = captureJournal(creator, onRecord);
    creator.survey.title = "Pending";

    // Act
    const detach = () => capture.detach();

    // Assert
    expect(detach).toThrow("store offline");
    expect(detach).not.toThrow();
    capture.snapshot();
    creator.survey.title = "After";
    await Promise.resolve();
    expect(onRecord).toHaveBeenCalledTimes(1);
  });
});

describe("guard", () => {
  const throwingTarget = () =>
    Object.defineProperty({}, "title", {
      get: () => {
        throw new Error("recorder failure");
      },
    });

  it("records a snapshot when the recorder throws inside a transaction, and Creator keeps working", () => {
    // Arrange
    const { creator, base } = creatorWith({ title: "Kept" });
    const { records, detach } = record(creator);
    const target = throwingTarget();

    // Act
    const modify = () => {
      creator.startUndoRedoTransaction("edit");
      creator.setModified({ type: "PROPERTY_CHANGED", target, name: "title" });
      creator.stopUndoRedoTransaction();
    };

    // Assert
    expect(modify).not.toThrow();
    creator.survey.title = "Edited";
    detach();
    expect(ops(records())).toEqual([
      JournalOp.FullSnapshot,
      JournalOp.PropertyChanged,
    ]);
    expectReplayMatches(base, records(), creator);
    creator.undo();
    expect(creator.survey.title).toBe("Kept");
  });

  it("retries a failed fallback snapshot on the next change instead of throwing into Creator", () => {
    // Arrange
    const { creator, base } = creatorWith({ title: "Kept" });
    const { records, detach } = record(creator);
    vi.spyOn(JournalRecorder.prototype, "snapshot").mockImplementationOnce(
      () => {
        throw new Error("snapshot failure");
      },
    );
    const target = throwingTarget();

    // Act
    const modify = () =>
      creator.setModified({ type: "PROPERTY_CHANGED", target, name: "title" });

    // Assert
    expect(modify).not.toThrow();
    creator.survey.title = "Edited";
    detach();
    expect(ops(records())).toEqual([JournalOp.FullSnapshot]);
    expectReplayMatches(base, records(), creator);
  });
});
