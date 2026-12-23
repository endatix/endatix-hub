import { revalidatePath } from "next/cache";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiResult } from "@/lib/endatix-api/shared/api-result";
import { Result } from "@/lib/result";
import {
  addSampleResponseAction,
  loadSampleDefinitionAction,
} from "../sample-response.action";

const FORM_ID = "1234567890123456789";
const api = vi.hoisted(() => ({
  requireAllPermissions: vi.fn(),
  createTest: vi.fn(),
  getActiveDefinition: vi.fn(),
}));

vi.mock("@/auth", () => ({
  auth: vi.fn().mockResolvedValue({ accessToken: "token" }),
}));
vi.mock("@/features/auth/authorization", async () => ({
  ...(await import("@/features/auth/authorization/domain/permissions")),
  authorization: async () => ({
    requireAllPermissions: api.requireAllPermissions,
  }),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/endatix-api", () => ({
  EndatixApi: class {
    submissions = { createTest: api.createTest };
    forms = { getActiveDefinition: api.getActiveDefinition };
  },
}));

describe("sample response actions", () => {
  beforeEach(() => {
    api.requireAllPermissions.mockResolvedValue(undefined);
  });

  it.each([
    ["load", () => loadSampleDefinitionAction(FORM_ID)],
    ["add", () => addSampleResponseAction(FORM_ID, {})],
  ])("%s needs both permissions of the API", async (_name, call) => {
    // Arrange
    api.requireAllPermissions.mockRejectedValue(new Error("NEXT_REDIRECT"));

    // Act & Assert
    await expect(call()).rejects.toThrow("NEXT_REDIRECT");
    expect(api.requireAllPermissions).toHaveBeenCalledWith([
      "access.apps.hub",
      "submissions.create.onbehalf",
      "forms.test",
    ]);
    expect(api.createTest).not.toHaveBeenCalled();
    expect(api.getActiveDefinition).not.toHaveBeenCalled();
  });

  it("loads only what the answers need", async () => {
    // Arrange
    api.getActiveDefinition.mockResolvedValue(
      ApiResult.success({ id: "7", jsonData: "{}", customQuestions: ["{}"] }),
    );

    // Act
    const result = await loadSampleDefinitionAction(FORM_ID);

    // Assert
    expect(result).toEqual(
      Result.success({ jsonData: "{}", customQuestions: ["{}"] }),
    );
  });

  it("returns the id without the token, and refreshes the lists", async () => {
    // Arrange
    api.createTest.mockResolvedValue(
      ApiResult.success({ id: "9", token: "secret" }),
    );

    // Act
    const result = await addSampleResponseAction(FORM_ID, { q: 1 });

    // Assert
    expect(result).toEqual(Result.success("9"));
    expect(api.createTest).toHaveBeenCalledWith(FORM_ID, { q: 1 });
    expect(revalidatePath).toHaveBeenCalledWith(
      `/forms/${FORM_ID}/submissions`,
    );
    expect(revalidatePath).toHaveBeenCalledWith(`/forms/${FORM_ID}`);
  });

  it.each([
    ["load", () => loadSampleDefinitionAction(FORM_ID)],
    ["add", () => addSampleResponseAction(FORM_ID, {})],
  ])(
    "%s says that the form is off when it was switched off meanwhile",
    async (_name, call) => {
      // Arrange
      const gone = ApiResult.notFoundError("Form not found.", {
        statusCode: 404,
      });
      api.getActiveDefinition.mockResolvedValue(gone);
      api.createTest.mockResolvedValue(gone);

      // Act
      const result = await call();

      // Assert
      expect(result).toMatchObject({
        message: "This form is off, so it takes no responses.",
      });
      expect(revalidatePath).not.toHaveBeenCalled();
    },
  );
});
