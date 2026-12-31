import { beforeEach, describe, expect, it, vi } from "vitest";
import type { EndatixApi } from "@/lib/endatix-api";
import { ApiResult } from "@/lib/endatix-api/shared/api-result";
import { loadFormPreview } from "../load-form-preview.server";

const draft = { jsonData: '{"title":"Draft"}' };
const live = { jsonData: '{"title":"Live"}' };
const reads = {
  form: vi.fn(),
  draft: vi.fn(),
  definition: vi.fn(),
  theme: vi.fn(),
  questions: vi.fn(),
};
const api = {
  forms: { get: reads.form, drafts: { get: reads.draft } },
  definitions: { get: reads.definition },
  themes: { get: reads.theme },
  get: reads.questions,
} as unknown as EndatixApi;

const denied = () => ApiResult.forbiddenError("Forbidden");
const questions = (items: string[], totalPages = 1) =>
  ApiResult.success({
    items: items.map((jsonData) => ({ jsonData })),
    totalPages,
  });

beforeEach(() => {
  vi.resetAllMocks();
  reads.form.mockResolvedValue(
    ApiResult.success({ themeId: "3", activeDefinitionId: "9" }),
  );
  reads.draft.mockResolvedValue(ApiResult.success(draft));
  reads.definition.mockResolvedValue(ApiResult.success(live));
  reads.theme.mockResolvedValue(ApiResult.success({ jsonData: '{"a":1}' }));
  reads.questions.mockResolvedValue(questions([]));
});

describe("loadFormPreview", () => {
  it("reads the draft with the form's theme and every page of custom questions", async () => {
    // Arrange
    reads.questions
      .mockResolvedValueOnce(questions(["one"], 2))
      .mockResolvedValueOnce(questions(["two"], 2));

    // Act
    const preview = await loadFormPreview(api, "7", "draft");

    // Assert
    expect(preview).toEqual({
      status: "ready",
      definition: { title: "Draft" },
      theme: '{"a":1}',
      customQuestions: ["one", "two"],
    });
    expect(reads.definition).not.toHaveBeenCalled();
  });

  it("reads the live version's own definition, not the draft", async () => {
    // Act
    const preview = await loadFormPreview(api, "7", "live");

    // Assert
    expect(preview).toMatchObject({ definition: { title: "Live" } });
    expect(reads.definition).toHaveBeenCalledWith("7", "9");
    expect(reads.draft).not.toHaveBeenCalled();
  });

  it("asks for no theme when the form has none", async () => {
    // Arrange
    reads.form.mockResolvedValue(ApiResult.success({}));
    reads.theme.mockResolvedValue(denied());

    // Act
    const preview = await loadFormPreview(api, "7", "draft");

    // Assert
    expect(preview).toMatchObject({ status: "ready", theme: undefined });
    expect(reads.theme).not.toHaveBeenCalled();
  });

  it.each([
    ["form", "this form"],
    ["draft", "this form"],
    ["theme", "the form's theme"],
    ["questions", "custom questions"],
  ] as const)("says what may not be read: %s", async (read, what) => {
    // Arrange
    reads[read].mockResolvedValue(denied());

    // Act
    const preview = await loadFormPreview(api, "7", "draft");

    // Assert
    expect(preview).toEqual({
      status: "unavailable",
      message: `Your role does not allow reading ${what}, so it can't be previewed. Ask an administrator for access.`,
    });
  });

  it("does not show a form with its theme missing", async () => {
    // Arrange
    reads.theme.mockResolvedValue(ApiResult.serverError("Down"));

    // Act
    const preview = await loadFormPreview(api, "7", "draft");

    // Assert
    expect(preview).toEqual({
      status: "unavailable",
      message: "The preview could not load. Close it and try again.",
    });
  });

  it("says so when there is no live version to show", async () => {
    // Arrange
    reads.form.mockResolvedValue(ApiResult.success({}));

    // Act
    const preview = await loadFormPreview(api, "7", "live");

    // Assert
    expect(preview).toMatchObject({ status: "unavailable" });
    expect(reads.definition).not.toHaveBeenCalled();
  });
});
