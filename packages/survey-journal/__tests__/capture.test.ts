// @vitest-environment jsdom
import { expect, it } from "vitest";
import { SurveyCreatorModel } from "survey-creator-core";
import {
  JOURNAL_VERSION,
  JournalOp,
  type IJournalRecord,
} from "survey-creator-core/collaboration";
import { captureJournal } from "../capture";
import { canonicalSurvey } from "../hash";
import { replaySegment } from "../replay";

it("keeps both emissions when the recorder changes its last record", () => {
  // Arrange
  const creator = new SurveyCreatorModel({});
  creator.JSON = {
    pages: [{ name: "p", elements: [{ type: "text", name: "q" }] }],
  };
  const emissions: { seq: number; value: unknown }[] = [];
  const question = creator.survey.getQuestionByName("q");
  const detach = captureJournal(creator, (records) => {
    for (const record of records)
      emissions.push({
        seq: record.seq,
        value: "value" in record.payload && record.payload.value,
      });
  });

  // Act
  question.title = "First";
  question.title = "Second";
  detach();
  question.title = "Third";

  // Assert
  expect(emissions).toEqual([
    { seq: 1, value: "First" },
    { seq: 1, value: "Second" },
  ]);
});

it("falls back to a snapshot on a same-position choice drop and records the following edit", () => {
  const creator = new SurveyCreatorModel({});
  creator.JSON = {
    elements: [{ type: "radiogroup", name: "q", choices: ["a", "b"] }],
  };
  const ops: JournalOp[] = [];
  const detach = captureJournal(creator, (records) =>
    ops.push(...records.map((r) => r.op)),
  );
  const choices = creator.survey.getQuestionByName("q").choices;
  creator.startUndoRedoTransaction("drag");
  const [choice] = choices.splice(1, 1);
  choices.splice(1, 0, choice);
  creator.stopUndoRedoTransaction();
  creator.survey.title = "Still editable";
  detach();
  expect(JOURNAL_VERSION).toBe(1);
  expect(ops).toEqual([JournalOp.FullSnapshot, JournalOp.PropertyChanged]);
  creator.dispose();
});

it("replays the captured edits onto the base to the creator's document", async () => {
  // Arrange
  const base = {
    pages: [{ name: "p", elements: [{ type: "text", name: "q" }] }],
  };
  const creator = new SurveyCreatorModel({});
  creator.JSON = base;
  const records: IJournalRecord[] = [];
  let emittedJson = "";
  const detach = captureJournal(creator, (batch, jsonData) => {
    records.push(...batch);
    emittedJson = jsonData;
  });

  // Act
  creator.survey.title = "Hello";
  creator.survey.getQuestionByName("q").name = "renamed";
  await Promise.resolve();
  detach();

  // Assert
  const local = JSON.stringify(creator.JSON);
  expect(emittedJson).toBe(local);
  expect(canonicalSurvey(replaySegment(JSON.stringify(base), records))).toBe(
    canonicalSurvey(local),
  );
  creator.dispose();
});

it("records nothing for a JSON tab edit, which writes a whole draft", () => {
  // Arrange
  const creator = new SurveyCreatorModel({});
  const ops: JournalOp[] = [];
  const detach = captureJournal(creator, (records) =>
    ops.push(...records.map((r) => r.op)),
  );

  // Act
  creator.setModified({ type: "JSON_EDITOR" });
  detach();

  // Assert
  expect(ops).toEqual([]);
  creator.dispose();
});

it("records a snapshot when the recorder throws, instead of breaking Creator", () => {
  // Arrange
  const creator = new SurveyCreatorModel({});
  creator.JSON = { title: "Kept" };
  const ops: JournalOp[] = [];
  const detach = captureJournal(creator, (records) =>
    ops.push(...records.map((r) => r.op)),
  );
  const target = Object.defineProperty({}, "title", {
    get: () => {
      throw new Error("recorder failure");
    },
  });

  // Act
  const modify = () =>
    creator.setModified({ type: "PROPERTY_CHANGED", target, name: "title" });

  // Assert
  expect(modify).not.toThrow();
  detach();
  expect(ops).toEqual([JournalOp.FullSnapshot]);
  creator.dispose();
});
