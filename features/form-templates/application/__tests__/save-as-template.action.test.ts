import { beforeEach, describe, expect, it, vi } from "vitest";
import { auth } from "@/auth";
import { authorization } from "@/features/auth";
import { ApiResult, EndatixApi } from "@/lib/endatix-api";
import { Result } from "@/lib/result";
import { saveAsTemplateAction } from "../save-as-template.action";

vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("@/features/auth", () => ({ authorization: vi.fn() }));
vi.mock("@/lib/endatix-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/endatix-api")>()),
  EndatixApi: vi.fn(),
}));

const request = { formId: "42", name: "Intake", description: "From a form" };

describe("saveAsTemplateAction", () => {
  const getActiveDefinition = vi.fn();
  const create = vi.fn();
  const requireHubAccess = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(auth).mockResolvedValue({ accessToken: "route-jwt" } as never);
    vi.mocked(authorization).mockResolvedValue({ requireHubAccess } as never);
    vi.mocked(EndatixApi).mockImplementation(function () {
      return {
        forms: { getActiveDefinition },
        formTemplates: { create },
      } as never;
    });
    getActiveDefinition.mockResolvedValue(
      ApiResult.success({ id: "5", formId: "42", jsonData: '{"title":"T"}' }),
    );
    create.mockResolvedValue(ApiResult.success({ id: "77" }));
  });

  it("reads the active definition with the auth() token and saves its JSON as a template", async () => {
    // Act
    const result = await saveAsTemplateAction(request);

    // Assert
    expect(result).toEqual(Result.success("77"));
    expect(requireHubAccess).toHaveBeenCalledOnce();
    expect(EndatixApi).toHaveBeenCalledWith("route-jwt");
    expect(getActiveDefinition).toHaveBeenCalledExactlyOnceWith("42");
    expect(create).toHaveBeenCalledExactlyOnceWith({
      name: "Intake",
      description: "From a form",
      jsonData: '{"title":"T"}',
    });
  });

  it("does not create a template when the definition cannot be read", async () => {
    // Arrange
    getActiveDefinition.mockResolvedValue(ApiResult.notFoundError("Missing"));

    // Act
    const result = await saveAsTemplateAction(request);

    // Assert
    expect(result).toEqual(Result.error("Failed to save form as template"));
    expect(create).not.toHaveBeenCalled();
  });

  it("does not create a template from a definition with no JSON", async () => {
    // Arrange
    getActiveDefinition.mockResolvedValue(
      ApiResult.success({ id: "5", formId: "42", jsonData: "" }),
    );

    // Act
    const result = await saveAsTemplateAction(request);

    // Assert
    expect(result).toEqual(
      Result.error("Form definition not found or has no data"),
    );
    expect(create).not.toHaveBeenCalled();
  });
});
