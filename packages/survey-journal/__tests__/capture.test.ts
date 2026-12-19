// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";
import { SurveyCreatorModel } from "survey-creator-core";
import {
  JOURNAL_VERSION,
  JournalOp,
  type IJournalRecord,
} from "survey-creator-core/collaboration";
import { captureJournal } from "../capture";
import { canonicalSurvey } from "../hash";
import { replaySegment } from "../replay";

const creators: SurveyCreatorModel[] = [];

afterEach(() => {
  for (const creator of creators.splice(0)) creator.dispose();
});

function creatorWith(json: object) {
  const creator = new SurveyCreatorModel({});
  creator.JSON = json;
  creators.push(creator);
  return { creator, base: JSON.stringify(creator.JSON) };
}

function record(creator: SurveyCreatorModel) {
  const emissions: { records: IJournalRecord[]; jsonData: string }[] = [];
  const detach = captureJournal(creator, (records, jsonData) =>
    emissions.push({ records, jsonData }),
  );
  const records = () => emissions.flatMap((emission) => emission.records);
  return { emissions, records, detach };
}

function expectReplayMatches(
  base: string,
  records: IJournalRecord[],
  local: SurveyCreatorModel | string,
) {
  const document =
    typeof local === "string" ? local : JSON.stringify(local.JSON);
  expect(canonicalSurvey(replaySegment(base, records))).toBe(
    canonicalSurvey(document),
  );
}

it("emits one batch per microtask with the creator's document", async () => {
  // Arrange
  const { creator, base } = creatorWith({
    pages: [{ name: "p", elements: [{ type: "text", name: "q" }] }],
  });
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

it("keeps both emissions when the recorder changes its last record", () => {
  // Arrange
  const { creator, base } = creatorWith({
    pages: [{ name: "p", elements: [{ type: "text", name: "q" }] }],
  });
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
  ).toEqual([
    { seq: 1, value: "First" },
    { seq: 1, value: "Second" },
  ]);
  expectReplayMatches(base, records(), atDetach);
});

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
  expect(records().map((r) => r.op)).toEqual([
    JournalOp.FullSnapshot,
    JournalOp.PropertyChanged,
  ]);
  expectReplayMatches(base, records(), creator);
});

it("records nothing for a JSON tab edit, which writes a whole draft", () => {
  // Arrange
  const { creator } = creatorWith({ title: "Kept" });
  const { records, detach } = record(creator);

  // Act
  creator.setModified({ type: "JSON_EDITOR" });
  detach();

  // Assert
  expect(records()).toEqual([]);
});

it("records a snapshot when the recorder throws, instead of breaking Creator", () => {
  // Arrange
  const { creator, base } = creatorWith({ title: "Kept" });
  const { records, detach } = record(creator);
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
  expect(records().map((r) => r.op)).toEqual([JournalOp.FullSnapshot]);
  expectReplayMatches(base, records(), creator);
});
