import { beforeEach, describe, expect, it, vi } from "vitest";
import { initializeCustomQuestions } from "@/lib/questions";
import { registerAudioQuestion } from "@/lib/questions/audio-recorder";
import { prepareSurveyRuntime } from "../prepare-survey-runtime";

vi.mock("@/customizations/questions/question-registry", () => ({
  customQuestions: ["shipped"],
}));
vi.mock("@/lib/questions", () => ({ initializeCustomQuestions: vi.fn() }));
vi.mock("@/lib/questions/audio-recorder", () => ({
  registerAudioQuestion: vi.fn(),
}));
vi.mock("@/lib/questions/features/group-randomization", () => ({
  default: vi.fn(),
}));
const loadQuestion = vi.hoisted(() => vi.fn());
vi.mock("@/lib/questions/question-loader-module", () => ({
  questionLoaderModule: { loadQuestion },
}));

beforeEach(() => {
  vi.clearAllMocks();
});

describe("prepareSurveyRuntime", () => {
  it("registers the form's own questions after the shipped ones", async () => {
    // Act
    await prepareSurveyRuntime(["mine"]);

    // Assert
    expect(registerAudioQuestion).toHaveBeenCalled();
    expect(loadQuestion).toHaveBeenCalledWith("shipped");
    expect(initializeCustomQuestions).toHaveBeenCalledWith(["mine"]);
  });

  it("goes on when a shipped question fails to load", async () => {
    // Arrange
    loadQuestion.mockRejectedValueOnce(new Error("missing"));

    // Act
    await prepareSurveyRuntime([]);

    // Assert
    expect(initializeCustomQuestions).not.toHaveBeenCalled();
  });
});
