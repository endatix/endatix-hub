import { describe, expect, it } from "vitest";
import type { Question } from "survey-core";
import { DATA_LIST_PROPERTY_NAME } from "../../constants";
import { groupBoundQuestionNames } from "../group-bound-question-names";

function fakeQuestion(
  type: string,
  dataListId: unknown,
  name: string,
): Question {
  return {
    name,
    getType: () => type,
    getPropertyValue: (property: string) =>
      property === DATA_LIST_PROPERTY_NAME ? dataListId : undefined,
  } as Question;
}

describe("groupBoundQuestionNames", () => {
  it("maps each bound dropdown and tagbox list id to its questions' names", () => {
    // Arrange
    const questions = [
      fakeQuestion("dropdown", "12", "city"),
      fakeQuestion("tagbox", 12, "town"),
      fakeQuestion("dropdown", "99", "region"),
      fakeQuestion("text", "12", "note"),
      fakeQuestion("dropdown", "", "unbound"),
    ];

    // Act
    const namesById = groupBoundQuestionNames({
      getAllQuestions: () => questions,
    });

    // Assert
    expect([...namesById]).toEqual([
      ["12", ["city", "town"]],
      ["99", ["region"]],
    ]);
  });

  it("returns an empty map without a survey", () => {
    // Act
    const namesById = groupBoundQuestionNames(undefined);

    // Assert
    expect(namesById.size).toBe(0);
  });
});
