import { cookies } from "next/headers";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { auth } from "@/auth";
import { Result } from "@/lib/result";
import { respondentTokenStore } from "../respondent-token-store.server";

vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: vi.fn() }));

const FORM = "42";
const signedInAs = (id?: string) =>
  vi
    .mocked(auth)
    .mockResolvedValue(
      (id ? { provider: "endatix", user: { id } } : null) as never,
    );
const canContinue = async (shownId?: string) =>
  Result.isSuccess((await respondentTokenStore(FORM, shownId)).getToken(FORM));

describe("respondentTokenStore", () => {
  beforeEach(() => {
    let cookie: string | undefined;
    vi.mocked(cookies).mockResolvedValue({
      get: () => (cookie ? { value: cookie } : undefined),
      set: (_name: string, value: string) => {
        cookie = value;
      },
    } as never);
  });

  it("gives the cookie's response to the person who saved it, signed in again too", async () => {
    // Arrange
    signedInAs("7");
    const store = await respondentTokenStore(FORM);
    store.setToken({ formId: FORM, token: "token-1", submissionId: "1" });

    // Act & Assert
    expect(await canContinue()).toBe(true);
    signedInAs(undefined);
    expect(await canContinue()).toBe(false);
    expect(await canContinue("1")).toBe(true);
    signedInAs("8");
    expect(await canContinue("1")).toBe(false);
    signedInAs("7");
    expect(await canContinue()).toBe(true);
  });

  it("keeps a visitor's response without a sign-in", async () => {
    // Arrange
    signedInAs(undefined);
    const store = await respondentTokenStore(FORM);

    // Act
    store.setToken({ formId: FORM, token: "token-1", submissionId: "1" });

    // Assert
    expect(await canContinue()).toBe(true);
  });
});
