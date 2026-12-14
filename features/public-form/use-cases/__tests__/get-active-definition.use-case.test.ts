import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiResult } from "@/lib/endatix-api";
import { Result } from "@/lib/result";

const { session, activeDefinition } = vi.hoisted(() => ({
  session: vi.fn(),
  activeDefinition: vi.fn(),
}));

vi.mock("@/auth", () => ({ auth: session }));
vi.mock("@/lib/endatix-api", async (original) => ({
  ...(await original<typeof import("@/lib/endatix-api")>()),
  EndatixApi: class {
    constructor(private readonly token?: string) {}
    forms = {
      getActiveDefinition: (formId: string) =>
        activeDefinition(this.token, formId),
    };
  },
}));

import { getActiveDefinitionUseCase } from "../get-active-definition.use-case";

const definition = { id: "5", formId: "12", jsonData: "{}" };

describe("getActiveDefinitionUseCase", () => {
  beforeEach(() => {
    activeDefinition.mockResolvedValue(ApiResult.success(definition));
  });

  it("reads the active definition with the request's auth() credential", async () => {
    // Arrange
    session.mockResolvedValue({ accessToken: "route-jwt" });

    // Act
    const result = await getActiveDefinitionUseCase({ formId: "12" });

    // Assert
    expect(activeDefinition).toHaveBeenCalledExactlyOnceWith("route-jwt", "12");
    expect(result).toEqual(Result.success(definition));
  });

  it("reads anonymously without a session", async () => {
    // Arrange
    session.mockResolvedValue(null);

    // Act
    const result = await getActiveDefinitionUseCase({ formId: "12" });

    // Assert
    expect(activeDefinition).toHaveBeenCalledExactlyOnceWith(undefined, "12");
    expect(Result.isSuccess(result)).toBe(true);
  });

  it("returns an error when the definition cannot be read", async () => {
    // Arrange
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    session.mockResolvedValue(null);
    activeDefinition.mockResolvedValue(
      ApiResult.notFoundError("Form not found"),
    );

    // Act
    const result = await getActiveDefinitionUseCase({ formId: "12" });

    // Assert
    expect(Result.isError(result) && result.message).toBe(
      "Failed to load form: Form not found",
    );
  });

  it("keeps the API error code, trace id and status when the read fails", async () => {
    // Arrange
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    session.mockResolvedValue(null);
    activeDefinition.mockResolvedValue(
      ApiResult.notFoundError(
        "Form not found",
        { traceId: "trace-1", statusCode: 404 },
        "form_not_found",
      ),
    );

    // Act
    const result = await getActiveDefinitionUseCase({ formId: "12" });

    // Assert
    expect(result).toMatchObject({
      kind: Result.error("x").kind,
      message: "Failed to load form: Form not found",
      errorCode: "form_not_found",
      traceId: "trace-1",
      statusCode: 404,
    });
  });

  it("returns an error, not a null success, when the API answers with an empty body", async () => {
    // Arrange
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    session.mockResolvedValue(null);
    activeDefinition.mockResolvedValue(ApiResult.success(null));

    // Act
    const result = await getActiveDefinitionUseCase({ formId: "12" });

    // Assert
    expect(Result.isError(result) && result.message).toBe(
      "Failed to load form: the form has no active definition",
    );
  });
});
