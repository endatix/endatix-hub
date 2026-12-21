// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SurveyCreatorModel } from "survey-creator-core";
import type { IJournalRecord } from "survey-creator-core/collaboration";
import { captureJournal } from "../capture";
import {
  creatorWith,
  disposeCreators,
  expectReplayMatches,
  onePage,
  record,
  seqs,
} from "./capture-kit";

afterEach(disposeCreators);

describe("grouped changes", () => {
  function grouped(creator: SurveyCreatorModel, change: () => void) {
    creator.startUndoRedoTransaction("batch");
    change();
    creator.stopUndoRedoTransaction();
  }

  const addTexts = (creator: SurveyCreatorModel) => () => {
    for (let i = 0; i < 3; i++) creator.clickToolboxItem({ type: "text" });
  };

  it("replays several toolbox adds in one undo step", () => {
    // Arrange
    const { creator, base } = creatorWith(onePage);
    const { records, detach } = record(creator);

    // Act
    grouped(creator, addTexts(creator));
    detach();

    // Assert
    expect(seqs(records())).toEqual([1, 2, 3]);
    expectReplayMatches(base, records(), creator);
  });

  it("replays several adds at the front in one undo step", () => {
    // Arrange
    const { creator, base } = creatorWith(onePage);
    const { records, detach } = record(creator);
    const page = creator.survey.pages[0];

    // Act
    grouped(creator, () => {
      for (let i = 0; i < 3; i++) page.addNewQuestion("text", `front${i}`, 0);
    });
    detach();

    // Assert
    expectReplayMatches(base, records(), creator);
  });

  it("replays adds that are edited in the same undo step", () => {
    // Arrange
    const { creator, base } = creatorWith(onePage);
    const { records, detach } = record(creator);
    const page = creator.survey.pages[0];

    // Act
    grouped(creator, () => {
      for (let i = 0; i < 3; i++)
        page.addNewQuestion("text", `added${i}`).title = `Added ${i}`;
    });
    detach();

    // Assert
    expectReplayMatches(base, records(), creator);
  });

  it("replays the undo and the redo of a page added with a question", async () => {
    // Arrange
    const { creator, base } = creatorWith(onePage);
    const { emissions, detach } = record(creator);
    grouped(creator, () => {
      creator.survey.addNewPage("added").addNewQuestion("text", "inside");
    });
    await Promise.resolve();

    // Act
    creator.undo();
    await Promise.resolve();
    creator.redo();
    detach();

    // Assert
    const [added, undone, redone] = emissions;
    expectReplayMatches(base, added.records, added.jsonData);
    expectReplayMatches(added.jsonData, undone.records, undone.jsonData);
    expectReplayMatches(undone.jsonData, redone.records, creator);
  });

  it("replays the undo and the redo of grouped adds", async () => {
    // Arrange
    const { creator, base } = creatorWith(onePage);
    const { emissions, detach } = record(creator);
    grouped(creator, addTexts(creator));
    await Promise.resolve();

    // Act
    creator.undo();
    await Promise.resolve();
    creator.redo();
    detach();

    // Assert
    const [added, undone, redone] = emissions;
    expectReplayMatches(base, added.records, added.jsonData);
    expectReplayMatches(added.jsonData, undone.records, undone.jsonData);
    expectReplayMatches(undone.jsonData, redone.records, creator);
  });

  it("replays grouped adds after creator.JSON is assigned", () => {
    // Arrange
    const { creator } = creatorWith(onePage);
    const { records, snapshot, detach } = record(creator);
    creator.JSON = onePage;
    snapshot();
    const loaded = JSON.stringify(creator.JSON);

    // Act
    grouped(creator, addTexts(creator));
    detach();

    // Assert
    expectReplayMatches(loaded, records().slice(1), creator);
  });

  it("keeps the order of grouped adds when their delivery is retried", async () => {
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
    grouped(creator, addTexts(creator));
    await Promise.resolve();
    creator.survey.title = "Next";
    detach();

    // Assert
    expect(seqs(delivered[0])).toEqual([1, 2, 3, 4]);
    expectReplayMatches(base, delivered[0], creator);
  });

  it("hands Creator's undo notifications back on detach", () => {
    // Arrange
    const { creator } = creatorWith(onePage);
    const controller = creator.undoRedoController;
    const { changesFinishedCallback } = controller.undoRedoManager;
    const { updateSurvey } = controller;

    // Act
    record(creator).detach();

    // Assert
    expect(controller.undoRedoManager.changesFinishedCallback).toBe(
      changesFinishedCallback,
    );
    expect(controller.updateSurvey).toBe(updateSurvey);
  });
});
