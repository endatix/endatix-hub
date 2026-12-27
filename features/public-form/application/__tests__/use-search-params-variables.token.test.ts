// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, Mock } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";
import { SurveyModel } from "survey-core";
import { useSearchParamsVariables } from "../use-search-params-variables.hook";
import { submitPublicForm } from "../submit-public-form";
import { ApiResult } from "@/lib/endatix-api";

const searchParams = new URLSearchParams();

vi.mock("next/navigation", () => ({
  useSearchParams: () => searchParams,
  useRouter: () => ({ replace: vi.fn() }),
}));
vi.mock("../submit-public-form", () => ({ submitPublicForm: vi.fn() }));
vi.mock("../open-public-form", () => ({ openPublicForm: vi.fn() }));
vi.mock("@/features/analytics/posthog/client", () => ({
  captureException: vi.fn(),
}));

describe("useSearchParamsVariables on a link page", () => {
  const submit = submitPublicForm as Mock;

  beforeEach(() => {
    submit
      .mockReset()
      .mockResolvedValue(ApiResult.success({ submissionId: "1" }));
    [...searchParams.keys()].forEach((key) => searchParams.delete(key));
  });

  it("saves query-string variables with the link's token", async () => {
    // Arrange
    searchParams.set("token", "link-token");
    searchParams.set("utm_source", "newsletter");
    const { result } = renderHook(() =>
      useSearchParamsVariables("form-1", { urlToken: "link-token" }),
    );

    // Act
    act(() => {
      result.current.processSearchParams(new SurveyModel());
    });

    // Assert
    await waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
    expect(submit).toHaveBeenCalledWith(
      "form-1",
      expect.objectContaining({
        metadata: expect.stringContaining("newsletter"),
      }),
      "link-token",
      undefined,
    );
  });
});
