import { describe, expect, it, vi } from "vitest";
import { getCustomQuestionsAction } from "@/features/forms/application/actions/get-custom-questions.action";
import { Result } from "@/lib/result";
import { loadBuiltInCustomQuestionClasses } from "../survey-creator-custom-questions";

vi.mock(
  "@/features/forms/application/actions/get-custom-questions.action",
  () => ({ getCustomQuestionsAction: vi.fn() }),
);

const action = vi.mocked(getCustomQuestionsAction);

describe("loadBuiltInCustomQuestionClasses", () => {
  it.each([
    ["an error result", () => Promise.resolve(Result.error("Forbidden"))],
    ["no answer", () => Promise.resolve(undefined)],
    ["a request that fails", () => Promise.reject(new Error("offline"))],
  ])("gives up on %s", async (_, answer) => {
    // Arrange
    action.mockImplementation(answer as typeof getCustomQuestionsAction);

    // Act
    const classes = await loadBuiltInCustomQuestionClasses();

    // Assert
    expect(classes).toBeNull();
  });

  it("gives up on a request that never answers", async () => {
    // Arrange
    vi.useFakeTimers();
    action.mockReturnValue(new Promise(() => {}));

    // Act
    const loading = loadBuiltInCustomQuestionClasses();
    await vi.advanceTimersByTimeAsync(20_000);

    // Assert
    expect(await loading).toBeNull();
    vi.useRealTimers();
  });
});
