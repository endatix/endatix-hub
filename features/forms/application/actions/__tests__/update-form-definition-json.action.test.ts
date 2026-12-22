import { beforeEach, expect, it, vi } from "vitest";
import { authorization } from "@/features/auth/authorization";
import { formPublishFlag } from "@/lib/feature-flags/form-publish";
import { Result } from "@/lib/result";
import { updateFormDefinition } from "@/services/api";
import { updateFormDefinitionJsonAction } from "../update-form-definition-json.action";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/features/auth/authorization", () => ({ authorization: vi.fn() }));
vi.mock("@/lib/feature-flags/form-publish", () => ({
  formPublishFlag: vi.fn(),
}));
vi.mock("@/services/api", () => ({ updateFormDefinition: vi.fn() }));

beforeEach(() => {
  vi.mocked(authorization).mockResolvedValue({
    requireHubAccess: vi.fn(),
  } as never);
});

it("saves the live definition while the flag is off", async () => {
  // Arrange
  vi.mocked(formPublishFlag).mockResolvedValue(false);

  // Act
  const saved = await updateFormDefinitionJsonAction("42", false, {
    title: "Edited",
  });

  // Assert
  expect(saved).toEqual(Result.success("42"));
  expect(updateFormDefinition).toHaveBeenCalledWith(
    "42",
    false,
    '{"title":"Edited"}',
  );
});

it("refuses a designer opened before the flag was turned on, and says how to keep the edits", async () => {
  // Arrange
  vi.mocked(formPublishFlag).mockResolvedValue(true);

  // Act
  const refused = await updateFormDefinitionJsonAction("42", false, {});

  // Assert
  expect(refused).toEqual(
    Result.error(expect.stringContaining("Download your changes")),
  );
  expect(updateFormDefinition).not.toHaveBeenCalled();
});
