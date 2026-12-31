import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiResult } from "@/lib/endatix-api/shared/api-result";
import { designerForms } from "../../edit-draft/designer-access.server";
import { readLiveForm } from "../read-live-form.server";

vi.mock("../../edit-draft/designer-access.server", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  designerForms: vi.fn(),
}));
vi.mock("@/auth", () => ({ auth: vi.fn() }));

const owner = { formId: "7", scope: "scope" };
const get = vi.fn();

beforeEach(() => {
  vi.mocked(designerForms).mockResolvedValue({ forms: { get } } as never);
});

describe("readLiveForm", () => {
  it("answers with the form the API has", async () => {
    // Arrange
    get.mockResolvedValueOnce(ApiResult.success({ id: "7" }));

    // Act & Assert
    await expect(readLiveForm(owner)).resolves.toEqual(
      ApiResult.success({ id: "7" }),
    );
  });

  it("hands on a failed read", async () => {
    // Arrange
    get.mockResolvedValueOnce(ApiResult.forbiddenError("No."));

    // Act
    const read = await readLiveForm(owner);

    // Assert
    expect(read.success).toBe(false);
  });

  it("refuses an author who may not view the form, without reading it", async () => {
    // Arrange
    vi.mocked(designerForms).mockResolvedValueOnce({
      kind: "failed",
      message: "You don't have permission to view this form.",
    });

    // Act
    const read = await readLiveForm(owner);

    // Assert
    expect(read.success).toBe(false);
    expect(get).not.toHaveBeenCalled();
  });
});
