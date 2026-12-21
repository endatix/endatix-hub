// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SurveyCreatorModel } from "survey-creator-core";
import {
  JournalOp,
  type IJournalRecord,
} from "survey-creator-core/collaboration";
import { captureJournal } from "../capture";
import { replaySegment } from "../replay";
import {
  creatorWith,
  disposeCreators,
  expectReplayMatches,
  onePage,
  ops,
  record,
  seqs,
} from "./capture-kit";

afterEach(disposeCreators);

function inOneStep(creator: SurveyCreatorModel, change: () => void) {
  creator.startUndoRedoTransaction("step");
  change();
  creator.stopUndoRedoTransaction();
}

const addTexts = (creator: SurveyCreatorModel) => () => {
  for (let i = 0; i < 3; i++) creator.clickToolboxItem({ type: "text" });
};

const addEditedTexts = (creator: SurveyCreatorModel, at?: number) => () => {
  const page = creator.survey.pages[0];
  for (let i = 0; i < 3; i++)
    page.addNewQuestion("text", `added${i}`, at).title = `Added ${i}`;
};

describe("several changes in one undo step", () => {
  it("replays several toolbox adds", () => {
    // Arrange
    const { creator, base } = creatorWith(onePage);
    const { records, detach } = record(creator);

    // Act
    inOneStep(creator, addTexts(creator));
    detach();

    // Assert
    expect(seqs(records())).toEqual([1, 2, 3]);
    expectReplayMatches(base, records(), creator);
  });

  it("replays several adds at the front", () => {
    // Arrange
    const { creator, base } = creatorWith(onePage);
    const { records, detach } = record(creator);
    const page = creator.survey.pages[0];

    // Act
    inOneStep(creator, () => {
      for (let i = 0; i < 3; i++) page.addNewQuestion("text", `front${i}`, 0);
    });
    detach();

    // Assert
    expectReplayMatches(base, records(), creator);
  });

  it("replays adds that are edited in the same step", () => {
    // Arrange
    const { creator, base } = creatorWith(onePage);
    const { records, detach } = record(creator);

    // Act
    inOneStep(creator, addEditedTexts(creator));
    detach();

    // Assert
    expectReplayMatches(base, records(), creator);
  });

  it("does not replay inserts interleaved with edits out of index order (hub#1725)", () => {
    // Arrange
    const { creator, base } = creatorWith(onePage);
    const { records, detach } = record(creator);

    // Act
    inOneStep(creator, addEditedTexts(creator, 0));
    detach();

    // Assert: a known limit, endatix-hub#1725; autosave saves the whole form instead.
    expect(() => replaySegment(base, records())).toThrow(
      "Draft journal replay failed.",
    );
  });

  it("replays adds followed by a removal from the same page", () => {
    // Arrange
    const { creator, base } = creatorWith({
      pages: [
        {
          name: "p",
          elements: [
            { type: "text", name: "q" },
            { type: "text", name: "r" },
          ],
        },
      ],
    });
    const { records, detach } = record(creator);
    const page = creator.survey.pages[0];

    // Act
    inOneStep(creator, () => {
      page.addNewQuestion("text", "a");
      page.addNewQuestion("text", "b");
      page.removeElement(creator.survey.getQuestionByName("q"));
    });
    detach();

    // Assert
    expectReplayMatches(base, records(), creator);
  });

  it("keeps an edit that Creator merges into the earlier step in its slot", () => {
    // Arrange
    const { creator, base } = creatorWith(onePage);
    const { records, detach } = record(creator);
    creator.survey.title = "Before";

    // Act
    inOneStep(creator, () => {
      creator.clickToolboxItem({ type: "text" });
      creator.survey.title = "During";
    });
    detach();

    // Assert
    expect(ops(records())).toEqual([
      JournalOp.PropertyChanged,
      JournalOp.ArrayChanged,
    ]);
    expectReplayMatches(base, records(), creator);
  });

  it("replays them after creator.JSON is assigned", () => {
    // Arrange
    const { creator } = creatorWith(onePage);
    const { records, snapshot, detach } = record(creator);
    creator.JSON = onePage;
    snapshot();
    const loaded = JSON.stringify(creator.JSON);

    // Act
    inOneStep(creator, addTexts(creator));
    detach();

    // Assert
    expectReplayMatches(loaded, records().slice(1), creator);
  });

  it("keeps their order when the delivery is retried", async () => {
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
    inOneStep(creator, addTexts(creator));
    await Promise.resolve();
    creator.survey.title = "Next";
    detach();

    // Assert
    expect(seqs(delivered[0])).toEqual([1, 2, 3, 4]);
    expectReplayMatches(base, delivered[0], creator);
  });
});

describe("undo and redo", () => {
  const sixTexts = {
    pages: [
      {
        name: "p",
        elements: ["a", "b", "c", "d", "e", "f"].map((name) => ({
          type: "text",
          name,
        })),
      },
    ],
  };
  const removeNamed =
    (...names: string[]) =>
    (creator: SurveyCreatorModel) =>
    () => {
      for (const name of names)
        creator.survey.pages[0].removeElement(
          creator.survey.getQuestionByName(name),
        );
    };

  it.each([
    ["several adds", onePage, addTexts],
    [
      "a page added with a question",
      onePage,
      (creator: SurveyCreatorModel) => () =>
        creator.survey.addNewPage("added").addNewQuestion("text", "inside"),
    ],
    [
      "an edit and a removal",
      onePage,
      (creator: SurveyCreatorModel) => () => {
        const question = creator.survey.getQuestionByName("q");
        question.title = "Edited";
        creator.survey.pages[0].removeElement(question);
      },
    ],
    ["three adjacent deletes", sixTexts, removeNamed("b", "c", "d")],
    ["three deletes apart", sixTexts, removeNamed("a", "c", "e")],
  ])(
    "replays the step, its undo and its redo: %s",
    async (_, start, change) => {
      // Arrange
      const { creator, base } = creatorWith(start);
      const { emissions, detach } = record(creator);
      inOneStep(creator, change(creator));
      await Promise.resolve();

      // Act
      creator.undo();
      await Promise.resolve();
      creator.redo();
      detach();

      // Assert
      expect(emissions).toHaveLength(3);
      const [done, undone, redone] = emissions;
      expectReplayMatches(base, done.records, done.jsonData);
      expectReplayMatches(done.jsonData, undone.records, undone.jsonData);
      expectReplayMatches(undone.jsonData, redone.records, creator);
    },
  );
});

describe("detach", () => {
  it("hands Creator's undo notifications back, also after a survey load", () => {
    // Arrange
    const { creator } = creatorWith(onePage);
    const controller = creator.undoRedoController;
    const { updateSurvey } = controller;
    const capture = record(creator);
    creator.JSON = onePage;
    const { changesFinishedCallback } = controller.undoRedoManager;

    // Act
    capture.detach();

    // Assert
    expect(controller.undoRedoManager.changesFinishedCallback).not.toBe(
      changesFinishedCallback,
    );
    expect(controller.updateSurvey).toBe(updateSurvey);
  });

  it("leaves a capture attached later working when the earlier one detaches", () => {
    // Arrange
    const { creator, base } = creatorWith(onePage);
    const first = record(creator);
    const second = record(creator);

    // Act
    first.detach();
    inOneStep(creator, addTexts(creator));
    const beforeLoad = JSON.stringify(creator.JSON);
    creator.JSON = onePage;
    second.snapshot();
    inOneStep(creator, addTexts(creator));
    second.detach();

    // Assert
    expect(first.records()).toEqual([]);
    const records = second.records();
    const loaded = ops(records).indexOf(JournalOp.FullSnapshot);
    expectReplayMatches(base, records.slice(0, loaded), beforeLoad);
    expectReplayMatches(
      JSON.stringify(onePage),
      records.slice(loaded + 1),
      creator,
    );
  });
});
