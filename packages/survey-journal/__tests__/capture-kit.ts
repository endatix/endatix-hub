import { expect } from "vitest";
import { SurveyCreatorModel } from "survey-creator-core";
import type { IJournalRecord } from "survey-creator-core/collaboration";
import { captureJournal, type CaptureOptions } from "../capture";
import { canonicalSurvey } from "../hash";
import { replaySegment } from "../replay";

const creators: SurveyCreatorModel[] = [];

/** Disposes every creator `creatorWith` made; call it from `afterEach`. */
export function disposeCreators() {
  for (const creator of creators.splice(0)) creator.dispose();
}

export function creatorWith(json: object) {
  const creator = new SurveyCreatorModel({});
  creator.JSON = json;
  creators.push(creator);
  return { creator, base: JSON.stringify(creator.JSON) };
}

export function record(creator: SurveyCreatorModel, options?: CaptureOptions) {
  const emissions: { records: IJournalRecord[]; jsonData: string }[] = [];
  const capture = captureJournal(
    creator,
    (records, jsonData) => emissions.push({ records, jsonData }),
    options,
  );
  const records = () => emissions.flatMap((emission) => emission.records);
  return { emissions, records, ...capture };
}

export function expectReplayMatches(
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

export const seqs = (records: IJournalRecord[]) => records.map((r) => r.seq);
export const ops = (records: IJournalRecord[]) => records.map((r) => r.op);
export const onePage = {
  pages: [{ name: "p", elements: [{ type: "text", name: "q" }] }],
};
