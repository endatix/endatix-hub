import { describe, expect, it } from "vitest";
import { Result } from "@/lib/result";
import type { Form } from "@/types";
import { listsPublishStates, type FormsListResult } from "../list-forms.server";

const page = (...items: Partial<Form>[]) =>
  Result.success({ items }) as unknown as FormsListResult;

describe("listsPublishStates", () => {
  it.each([
    ["a new API", page({ draftModifiedAt: null }), true],
    ["an older API", page({ publishedAt: null }), false],
    ["an empty page, which shows nothing about the API", page(), true],
    ["a failed read", Result.error("Down") as FormsListResult, true],
  ])("of %s is %s", async (_, list, supported) => {
    // Act & Assert
    expect(await listsPublishStates(Promise.resolve(list))).toBe(supported);
  });
});
