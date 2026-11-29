import type { Account, Session } from "next-auth";
import type { CredentialsConfig } from "next-auth/providers/credentials";
import { UnsecuredJWT } from "jose";
import { describe, expect, it, vi } from "vitest";
import { EndatixAuthProvider } from "../endatix-auth-provider";

const { signIn } = vi.hoisted(() => ({ signIn: vi.fn() }));
vi.mock("@/lib/endatix-api", () => ({
  EndatixApi: class { auth = { signIn }; },
}));

const provider = new EndatixAuthProvider();
const original = { iss: "fixture", sub: "7", sid: "82b619b8-c748-441f-95ce-98d5afdc40b6" };
const replacement = { iss: "different-fixture", sub: "8", sid: "1e5289e4-6e13-4c6b-b1b7-58da713b7531" };
const account: Account = { provider: provider.id, providerAccountId: "7", type: "credentials" };

async function signInToken(claims: Record<string, string>) {
  const accessToken = new UnsecuredJWT(claims).encode();
  signIn.mockResolvedValue({ success: true, data: { email: "owner@example.test", accessToken, refreshToken: "fixture" } });
  const authorize = provider.getProviderConfig().options?.authorize as CredentialsConfig["authorize"];
  const user = await authorize({ email: "owner@example.test", password: "fixture" }, new Request("https://hub.example.test"));
  if (!user) throw new Error("Expected a synthetic native login.");
  return provider.handleJWT({ token: {}, user, account, trigger: "signIn" });
}

describe("native login lineage", () => {
  it("retains the login identity across a token update and omits the lineage from the browser session projection", async () => {
    const token = await signInToken(original);
    const session = {
      expires: "2099-12-01", accessToken: new UnsecuredJWT(replacement).encode(), nativeLogin: replacement,
    };
    const updated = await provider.handleJWT({ token, trigger: "update", session });
    expect(updated.access_token).toBe(session.accessToken);
    expect(updated.nativeLogin).toEqual(original);
    const publicSession = await provider.handleSession({ token: updated, session: { expires: session.expires } });
    expect(publicSession).not.toHaveProperty("nativeLogin");
  });

  it("does not backfill older sessions from a new bearer or from client-provided session fields", async () => {
    const token = await signInToken({ iss: "fixture", sub: "7" });
    const session: Session & { nativeLogin: typeof replacement } = {
      expires: "2099-12-01", accessToken: new UnsecuredJWT(replacement).encode(), nativeLogin: replacement,
    };
    const updated = await provider.handleJWT({ token, trigger: "update", session });
    expect(updated.nativeLogin).toBeUndefined();
  });
});
