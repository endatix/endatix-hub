import { describe, expect, it, vi } from "vitest";
import { auth } from "@/auth";
import { respondentKey } from "../respondent-key.server";

vi.mock("@/auth", () => ({ auth: vi.fn() }));

const keyOf = (session: object | null, formId = "42") => {
  vi.mocked(auth).mockResolvedValueOnce(session as never);
  return respondentKey(formId);
};
const person = (id?: string, provider = "endatix") => ({
  provider,
  user: { id, name: "Ada", email: "ada@example.com" },
});

describe("respondentKey", () => {
  it("is the same for one person on one form, also in a new session", async () => {
    // Act
    const first = await keyOf({ ...person("7"), accessToken: "a" });
    const second = await keyOf({ ...person("7"), accessToken: "b" });

    // Assert
    expect(first).toMatch(/^[0-9a-f]{32}$/);
    expect(second).toBe(first);
  });

  it("differs per person, sign-in method and form", async () => {
    // Act
    const keys = await Promise.all([
      keyOf(null),
      keyOf(person("7")),
      keyOf(person("8")),
      keyOf(person("7", "keycloak")),
      keyOf(person("7"), "43"),
    ]);

    // Assert
    expect(new Set(keys).size).toBe(5);
  });

  it("is unknown for a session without a user ID", async () => {
    // Act & Assert
    expect(await keyOf(person())).toBeUndefined();
  });
});
