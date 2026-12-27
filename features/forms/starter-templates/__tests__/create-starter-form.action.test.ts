import { beforeEach, describe, expect, it, vi } from "vitest";
import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { authorization, Permissions } from "@/features/auth/authorization";
import { ApiResult, EndatixApi } from "@/lib/endatix-api";
import { Result } from "@/lib/result";
import {
  createBlankFormAction,
  createFormFromStarterAction,
} from "../create-starter-form.action";
import contactRequest from "../templates/contact-request.json";

vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/features/auth/authorization", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/features/auth/authorization")>();
  return { ...actual, authorization: vi.fn() };
});
vi.mock("@/lib/endatix-api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/endatix-api")>();
  return { ...actual, EndatixApi: vi.fn() };
});

const REDIRECT = new Error("NEXT_REDIRECT");
const create = vi.fn();
const requirePermission = vi.fn();

beforeEach(() => {
  vi.resetAllMocks();
  create.mockResolvedValue(ApiResult.success({ id: "42" }));
  vi.mocked(auth).mockResolvedValue({ accessToken: "token" } as never);
  vi.mocked(authorization).mockResolvedValue({
    requireHubAccess: vi.fn(),
    requirePermission,
  } as never);
  vi.mocked(EndatixApi).mockImplementation(function () {
    return { forms: { create } } as never;
  });
});

describe("createFormFromStarterAction", () => {
  it("creates a form with the starter's name and survey, without its description", async () => {
    // Act
    const result = await createFormFromStarterAction({
      starterId: "contact-request",
      folderId: "7",
    });

    // Assert
    expect(result).toEqual(Result.success("42"));
    expect(create).toHaveBeenCalledExactlyOnceWith({
      name: "Contact request",
      isEnabled: true,
      formDefinitionJsonData: JSON.stringify(contactRequest),
      folderId: "7",
    });
    expect(revalidatePath).toHaveBeenCalledWith("/(main)/forms");
  });

  it.each(["unknown", "toString", ""])(
    "refuses the unknown id %j",
    async (starterId) => {
      // Act
      const result = await createFormFromStarterAction({ starterId });

      // Assert
      expect(Result.isError(result)).toBe(true);
      expect(create).not.toHaveBeenCalled();
    },
  );

  it("passes on why the API refused the form", async () => {
    // Arrange
    create.mockResolvedValue(
      ApiResult.validationError("A folder is required."),
    );

    // Act
    const result = await createFormFromStarterAction({
      starterId: "contact-request",
    });

    // Assert
    expect(result).toMatchObject({ message: "A folder is required." });
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});

describe("createBlankFormAction", () => {
  it("creates an empty form", async () => {
    // Act
    const result = await createBlankFormAction();

    // Assert
    expect(result).toEqual(Result.success("42"));
    expect(create.mock.calls[0][0]).toMatchObject({
      name: "Untitled form",
      formDefinitionJsonData: "{}",
    });
  });
});

it.each([
  ["a starter", () => createFormFromStarterAction({ starterId: "x" })],
  ["a blank form", () => createBlankFormAction()],
])("redirects someone without forms.create who asks for %s", async (_, act) => {
  // Arrange
  requirePermission.mockRejectedValue(REDIRECT);

  // Act & Assert
  await expect(act()).rejects.toBe(REDIRECT);
  expect(requirePermission).toHaveBeenCalledWith(Permissions.Forms.Create);
  expect(create).not.toHaveBeenCalled();
});
