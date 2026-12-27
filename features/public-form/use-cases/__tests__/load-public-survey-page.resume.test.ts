import { getActiveDefinitionUseCase } from "@/features/public-form/use-cases/get-active-definition.use-case";
import { getPartialSubmissionUseCase } from "@/features/public-form/use-cases/get-partial-submission.use-case";
import { getPublicFormAccessUseCase } from "@/features/public-form/use-cases/get-public-form-access.use-case";
import { loadPublicSurveyPageUseCase } from "@/features/public-form/use-cases/load-public-survey-page.use-case";
import { ApiResult, type Submission } from "@/lib/endatix-api";
import type { PublicFormAccessResponse } from "@/lib/endatix-api/forms/types";
import { Result } from "@/lib/result";
import type { ActiveDefinition } from "@/types";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock(
  "@/features/public-form/use-cases/get-active-definition.use-case",
  () => ({ getActiveDefinitionUseCase: vi.fn() }),
);
vi.mock(
  "@/features/public-form/use-cases/get-partial-submission.use-case",
  () => ({ getPartialSubmissionUseCase: vi.fn() }),
);
vi.mock(
  "@/features/public-form/use-cases/get-public-form-access.use-case",
  () => ({ getPublicFormAccessUseCase: vi.fn() }),
);

const formId = "12";
const tokenStore = { getAccessToken: () => undefined } as never;
const startedAt = new Date("2026-12-01T09:00:00.000Z");
const publishedAt = new Date("2026-12-20T09:00:00.000Z");

const versionTwo: ActiveDefinition = {
  id: "2",
  formId,
  isActive: true,
  isDraft: false,
  jsonData: '{"title":"Version 2"}',
  createdAt: publishedAt,
  modifiedAt: publishedAt,
  themeModel: '{"themeName":"current"}',
  customQuestions: ['{"name":"current"}'],
  requiresReCaptcha: true,
  limitOnePerUser: true,
  metadata: '{"embed":"current"}',
};

/** `formDefinition` as the by-token read returns it (endatix#2177): the form's own settings stay empty. */
const startedOnVersionOne = {
  id: "7",
  formId,
  formDefinitionId: "1",
  isComplete: false,
  jsonData: '{"q1":"started"}',
  formDefinition: {
    id: "1",
    isDraft: false,
    jsonData: '{"title":"Version 1"}',
    createdAt: startedAt,
    modifiedAt: startedAt,
    themeModel: null,
  },
} as unknown as Submission;

async function loadPage() {
  const page = await loadPublicSurveyPageUseCase({ formId, tokenStore });
  if (page.kind !== "success") throw new Error(`Page did not load: ${page.kind}`);
  return page;
}

describe("loadPublicSurveyPageUseCase after a newer version is published", () => {
  beforeEach(() => {
    vi.mocked(getPublicFormAccessUseCase).mockResolvedValue(
      Result.success({
        canStartNewSubmission: true,
        hasUserSubmitted: false,
        isRespondentTestMode: false,
      } as PublicFormAccessResponse),
    );
    vi.mocked(getActiveDefinitionUseCase).mockResolvedValue(
      Result.success(versionTwo),
    );
  });

  it("shows a returning respondent the version they started, with the form's current settings", async () => {
    // Arrange
    vi.mocked(getPartialSubmissionUseCase).mockResolvedValue(
      ApiResult.success(startedOnVersionOne),
    );

    // Act
    const page = await loadPage();

    // Assert
    expect(page.submissionPhase).toBe("resume");
    expect(page.activeDefinition).toEqual({
      ...versionTwo,
      id: "1",
      jsonData: '{"title":"Version 1"}',
      createdAt: startedAt,
      modifiedAt: startedAt,
    });
  });

  it("sends the started version to the page once, not again inside the submission", async () => {
    // Arrange
    vi.mocked(getPartialSubmissionUseCase).mockResolvedValue(
      ApiResult.success(startedOnVersionOne),
    );

    // Act
    const page = await loadPage();

    // Assert
    expect(page.submission).toMatchObject({
      id: "7",
      jsonData: '{"q1":"started"}',
    });
    expect(page.submission).not.toHaveProperty("formDefinition");
  });

  it("shows a new respondent the live version", async () => {
    // Arrange
    vi.mocked(getPartialSubmissionUseCase).mockResolvedValue(
      ApiResult.notFoundError("No partial submission"),
    );

    // Act
    const page = await loadPage();

    // Assert
    expect(page.activeDefinition).toEqual(versionTwo);
    expect(page.submission).toBeUndefined();
  });

  it("falls back to the live version when the API leaves the started one out", async () => {
    // Arrange
    vi.mocked(getPartialSubmissionUseCase).mockResolvedValue(
      ApiResult.success({ ...startedOnVersionOne, formDefinition: undefined }),
    );

    // Act
    const page = await loadPage();

    // Assert
    expect(page.activeDefinition).toEqual(versionTwo);
    expect(page.submission?.id).toBe("7");
  });
});
