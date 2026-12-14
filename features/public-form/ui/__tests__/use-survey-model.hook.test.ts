// @vitest-environment jsdom
import { renderHook, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { TelemetryLogger } from "@/features/telemetry";
import type { Submission } from "@/lib/endatix-api";
import { useSurveyModel } from "../use-survey-model.hook";

vi.mock("@/features/telemetry", () => ({
  TelemetryLogger: { error: vi.fn() },
}));
const { mockUseSearchParamsVariables } = vi.hoisted(() => {
  const handlers = { processSearchParams: vi.fn(), cleanupUrl: vi.fn() };
  return { mockUseSearchParamsVariables: vi.fn(() => handlers) };
});
vi.mock("../../application/use-search-params-variables.hook", () => ({
  useSearchParamsVariables: mockUseSearchParamsVariables,
}));

it("gives the query-string save the link's token", () => {
  // Arrange & Act
  renderHook(() =>
    useSurveyModel({ formId: "1", definition: "{}", urlToken: "link-token" }),
  );

  // Assert
  expect(mockUseSearchParamsVariables).toHaveBeenCalledWith("1", {
    urlToken: "link-token",
  });
});

it("reports an initialization failure without logging definition contents", async () => {
  // Arrange & Act
  const { result } = renderHook(() =>
    useSurveyModel({ formId: "1", definition: "private malformed definition" }),
  );

  // Assert
  await waitFor(() =>
    expect(result.current.error).toBe("Failed to initialize survey"),
  );
  expect(TelemetryLogger.error).toHaveBeenCalledExactlyOnceWith(
    "Failed to initialize survey",
    undefined,
    { failureKind: "syntax" },
  );
});

it("resumes on the saved page with translated controls and restored answers", async () => {
  // Arrange
  const submission: Submission = {
    id: "1",
    formId: "2",
    formDefinitionId: "3",
    createdAt: new Date(),
    isComplete: false,
    status: "draft",
    token: "",
    currentPage: 1,
    jsonData: '{"name":"Ada"}',
    metadata: '{"variables":{"team":"West"}}',
  };
  const definition = JSON.stringify({
    locale: "fr-CA",
    pages: [
      { elements: [{ type: "text", name: "name" }] },
      { elements: [{ type: "text", name: "email" }] },
    ],
  });

  // Act
  const { result } = renderHook(() =>
    useSurveyModel({ formId: submission.formId, definition, submission }),
  );

  // Assert
  await waitFor(() => expect(result.current.surveyModel).not.toBeNull());
  const model = result.current.surveyModel;
  expect(model?.currentPageNo).toBe(1);
  expect(model?.pageNextText).toBe("Suivant");
  expect(model?.data.name).toBe("Ada");
  expect(model?.getVariable("team")).toBe("West");
});

it.each([
  { viewport: "a phone", width: 375, mobile: true },
  { viewport: "a desktop", width: 1280, mobile: false },
])("lays the survey out for $viewport from its first render", async ({ width, mobile }) => {
  // Arrange
  vi.stubGlobal("innerWidth", width);
  const definition = JSON.stringify({ elements: [{ type: "checkbox", name: "brands", colCount: 3, choices: ["a", "b", "c"] }] });

  // Act
  const { result } = renderHook(() => useSurveyModel({ formId: "1", definition }));

  // Assert
  await waitFor(() => expect(result.current.surveyModel).toBeTruthy());
  expect(result.current.surveyModel?.isMobile).toBe(mobile);
  vi.unstubAllGlobals();
});
