import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiResult, EndatixApi } from "@/lib/endatix-api";
import { getFormsHeaderDataCached } from "../get-forms-header-data.server";

vi.mock("@/lib/endatix-api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/endatix-api")>();
  return { ...actual, EndatixApi: vi.fn() };
});

const getSettings = vi.fn();
const listFolders = vi.fn();

beforeEach(() => {
  vi.resetAllMocks();
  listFolders.mockResolvedValue(ApiResult.success([]));
  vi.mocked(EndatixApi).mockImplementation(function () {
    return { tenant: { getSettings }, folders: { list: listFolders } } as never;
  });
});

describe("getFormsHeaderDataCached", () => {
  it.each([
    [{ name: " Acme " }, "Acme"],
    [{ name: "  " }, undefined],
    [{ name: null }, undefined],
    [{}, undefined],
  ])("reads the organization's name from %j", async (settings, expected) => {
    // Arrange
    getSettings.mockResolvedValue(ApiResult.success(settings));

    // Act
    const data = await getFormsHeaderDataCached("token");

    // Assert
    expect(data.organizationName).toBe(expected);
  });

  it("tells failed requests from an empty organization", async () => {
    // Arrange
    getSettings.mockResolvedValue(ApiResult.serverError("down"));
    listFolders.mockResolvedValue(ApiResult.serverError("down"));

    // Act & Assert
    expect(await getFormsHeaderDataCached("token")).toEqual({
      requireFolderForNewForms: false,
      organizationName: undefined,
      folders: undefined,
    });
  });
});
