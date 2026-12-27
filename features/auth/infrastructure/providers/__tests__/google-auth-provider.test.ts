import { describe, expect, it } from "vitest";
import type { JWTParams } from "../../types";
import { GoogleAuthProvider } from "../google-auth-provider";

/** Auth.js makes `userId` anew at each sign-in; `providerAccountId` comes from Google. */
const signIn = async (userId: string, providerAccountId: string) => {
  const token = await new GoogleAuthProvider().handleJWT({
    token: {},
    user: { id: userId, email: "ada@example.com", name: "Ada" },
    account: { provider: "google", type: "oidc", providerAccountId },
  } as JWTParams);
  return token.id;
};

describe("GoogleAuthProvider", () => {
  it("gives a person the same ID at each sign-in, and another person another one", async () => {
    // Act
    const first = await signIn("random-1", "1001");
    const again = await signIn("random-2", "1001");
    const other = await signIn("random-3", "1002");

    // Assert
    expect(again).toBe(first);
    expect(other).not.toBe(first);
  });
});
