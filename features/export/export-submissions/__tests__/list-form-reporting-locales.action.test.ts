import { beforeEach, expect, it, vi } from "vitest";
import { ApiResult } from "@/lib/endatix-api/shared/api-result";
import { Result } from "@/lib/result";
import { listFormReportingLocalesAction } from "../list-form-reporting-locales.action";

const getFormSchemaLocales = vi.fn();

vi.mock("@/auth", () => ({
  auth: vi.fn().mockResolvedValue({ accessToken: "token" }),
}));
vi.mock("@/features/auth/authorization", () => ({
  authorization: vi.fn().mockResolvedValue({
    requireHubAccess: vi.fn().mockResolvedValue(undefined),
  }),
}));
vi.mock("@/lib/endatix-api", () => ({
  EndatixApi: vi.fn().mockImplementation(function () {
    return {
      reporting: {
        getFormSchemaLocales: (...args: unknown[]) =>
          getFormSchemaLocales(...args),
      },
    };
  }),
}));

const answer = (locales: unknown[], rebuild?: { state: string }) =>
  ApiResult.success({ formId: "7", locales, rebuild });

beforeEach(() => getFormSchemaLocales.mockReset());

it("returns the form's locales when its rows are whole", async () => {
  // Arrange
  getFormSchemaLocales.mockResolvedValue(
    answer(["default", "fr", " "], { state: "complete" }),
  );

  // Act
  const result = await listFormReportingLocalesAction("7");

  // Assert
  expect(result).toMatchObject({ value: ["default", "fr"] });
});

it("falls back to the default locale when none is listed", async () => {
  // Arrange
  getFormSchemaLocales.mockResolvedValue(answer([]));

  // Act
  const result = await listFormReportingLocalesAction("7");

  // Assert
  expect(result).toMatchObject({ value: ["default"] });
});

it("refuses readiness while a rebuild runs or after one failed", async () => {
  // Arrange
  getFormSchemaLocales.mockResolvedValueOnce(
    answer(["default"], { state: "running" }),
  );
  getFormSchemaLocales.mockResolvedValueOnce(
    answer(["default"], { state: "incomplete" }),
  );

  // Act
  const running = await listFormReportingLocalesAction("7");
  const incomplete = await listFormReportingLocalesAction("7");

  // Assert
  expect(Result.isError(running)).toBe(true);
  expect(Result.isError(incomplete)).toBe(true);
});
