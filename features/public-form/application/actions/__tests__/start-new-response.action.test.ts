import { beforeEach, expect, it, vi } from "vitest";
import { FormTokenCookieStore } from "@/features/public-form/infrastructure/cookie-store";
import { Result } from "@/lib/result";
import { startNewResponseAction } from "../start-new-response.action";

const jar = vi.hoisted(() => ({
  value: undefined as string | undefined,
  get: () => (jar.value ? { value: jar.value } : undefined),
  set: (_name: string, value: string) => {
    jar.value = value;
  },
}));
vi.mock("next/headers", () => ({ cookies: async () => jar }));

const store = () => new FormTokenCookieStore(jar as never);

beforeEach(() => {
  jar.value = undefined;
  store().setToken({ formId: "42", token: "a1b2", submissionId: "2" });
});

it("forgets the response that the page showed", async () => {
  // Act
  await startNewResponseAction("42", "2");

  // Assert
  expect(Result.isError(store().getToken("42"))).toBe(true);
});

it("keeps a response that another tab started", async () => {
  // Act
  const result = await startNewResponseAction("42", "1");

  // Assert
  expect(Result.isSuccess(result)).toBe(true);
  expect(store().getToken("42")).toMatchObject({ value: "a1b2" });
});
