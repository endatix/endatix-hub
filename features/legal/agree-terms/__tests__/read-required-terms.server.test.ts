import { describe, expect, it, vi } from "vitest";
import { ApiResult } from "@/lib/endatix-api/shared/api-result";
import { readRequiredTerms } from "../read-required-terms.server";

const { getPublished } = vi.hoisted(() => ({ getPublished: vi.fn() }));

vi.mock("@/lib/endatix-api", () => ({
  EndatixApi: class {
    legal = { getPublished };
  },
}));

describe("readRequiredTerms", () => {
  it("answers the current Terms while they are Required", async () => {
    const terms = { number: 2, required: true };
    getPublished.mockResolvedValue(ApiResult.success(terms));

    await expect(readRequiredTerms()).resolves.toEqual(terms);
  });

  it.each([
    ["published but not required", ApiResult.success({ required: false })],
    ["nothing published", ApiResult.notFoundError()],
    ["the read fails", ApiResult.serverError("Boom.")],
  ])("asks for no agreement when %s", async (_, read) => {
    getPublished.mockResolvedValue(read);

    await expect(readRequiredTerms()).resolves.toBeNull();
  });
});
