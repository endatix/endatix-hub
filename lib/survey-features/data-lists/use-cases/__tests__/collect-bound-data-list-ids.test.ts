import { describe, expect, it } from "vitest";
import { DATA_LIST_PROPERTY_NAME } from "../../constants";
import {
  collectBoundDataListIdsFromQuestions,
  groupBoundQuestionTitles,
} from "../collect-bound-data-list-ids";
import type { Question } from "survey-core";

function fakeQuestion(
  type: string,
  dataListId: unknown,
  { name = "q", title = "" }: { name?: string; title?: string } = {},
): Question {
  return {
    name,
    title,
    getType: () => type,
    getPropertyValue: (name: string) =>
      name === DATA_LIST_PROPERTY_NAME ? dataListId : undefined,
  } as Question;
}

describe("collectBoundDataListIdsFromQuestions", () => {
  it("returns unique bound dropdown and tagbox list ids", () => {
    // Arrange
    const questions = [
      fakeQuestion("dropdown", "12"),
      fakeQuestion("tagbox", 12),
      fakeQuestion("dropdown", "99"),
      fakeQuestion("text", "12"),
    ];

    // Act
    const ids = collectBoundDataListIdsFromQuestions(questions);

    // Assert
    expect(ids).toEqual(["12", "99"]);
  });
});

describe("groupBoundQuestionTitles", () => {
  it("maps each bound list id to its questions' titles, falling back to the name", () => {
    // Arrange
    const questions = [
      fakeQuestion("dropdown", "12", { name: "city", title: "City" }),
      fakeQuestion("tagbox", 12, { name: "town" }),
      fakeQuestion("dropdown", "99", { name: "region", title: "Region" }),
      fakeQuestion("text", "12", { name: "note", title: "Note" }),
    ];

    // Act
    const titlesById = groupBoundQuestionTitles({
      getAllQuestions: () => questions,
    });

    // Assert
    expect([...titlesById]).toEqual([
      ["12", ["City", "town"]],
      ["99", ["Region"]],
    ]);
  });

  it("returns an empty map without a survey", () => {
    // Act
    const titlesById = groupBoundQuestionTitles(undefined);

    // Assert
    expect(titlesById.size).toBe(0);
  });
});
