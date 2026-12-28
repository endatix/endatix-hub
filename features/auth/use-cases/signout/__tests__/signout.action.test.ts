import { describe, it, expect, vi, beforeEach } from "vitest";
import { SIGNIN_PATH } from "../../../infrastructure/auth-constants";
import { logoutAction } from "../signout.action";
import { cookies } from "next/headers";
import {
  FormTokenCookieStore,
  type CookieReader,
} from "@/features/public-form/infrastructure/cookie-store";
import { Result } from "@/lib/result";

const mockRedirect = vi.fn();
const mockSignOut = vi.fn();
const mockGetAuthJwtFromRequest = vi.fn();
const mockResolveFederatedLogoutUrl = vi.fn();
let formCookie: string | undefined;

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: () => (formCookie ? { value: formCookie } : undefined),
    set: (_name: string, value: string) => {
      formCookie = value;
    },
  }),
}));

vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    mockRedirect(path);
    throw new Error(`Redirect to ${path}`);
  },
}));

vi.mock("@/auth", () => ({
  signOut: (...args: unknown[]) => mockSignOut(...args),
}));

vi.mock("../../../infrastructure/auth-jwt.utils", () => ({
  getAuthJwtFromRequest: () => mockGetAuthJwtFromRequest(),
}));

vi.mock("../../../infrastructure/auth-logout.utils", () => ({
  resolveFederatedLogoutUrl: (...args: unknown[]) =>
    mockResolveFederatedLogoutUrl(...args),
}));

describe("logoutAction", () => {
  beforeEach(() => {
    formCookie = undefined;
    vi.stubEnv("NEXT_PUBLIC_BASE_PATH", "/app");
    mockSignOut.mockResolvedValue(undefined);
    mockGetAuthJwtFromRequest.mockResolvedValue(null);
    mockResolveFederatedLogoutUrl.mockReturnValue(null);
  });

  it("should redirect to signin without manually prefixing basePath", async () => {
    await expect(logoutAction()).rejects.toThrow(`Redirect to ${SIGNIN_PATH}`);

    expect(mockSignOut).toHaveBeenCalledWith({ redirect: false });
    expect(mockRedirect).toHaveBeenCalledWith(SIGNIN_PATH);
    expect(mockRedirect).not.toHaveBeenCalledWith("/app/signin");
  });

  it("keeps a person's response for their next sign-in, and closes it for a page left open", async () => {
    // Arrange
    formCookie = JSON.stringify({ "42": "token-1", $: "1.token-1.a1a1a1a1~" });
    const canContinue = async (reader: CookieReader) =>
      Result.isSuccess(
        new FormTokenCookieStore(
          (await cookies()) as never,
          undefined,
          reader,
        ).getToken("42"),
      );
    expect(await canContinue({ shownId: "1" })).toBe(true);

    // Act
    await expect(logoutAction()).rejects.toThrow(`Redirect to ${SIGNIN_PATH}`);

    // Assert
    expect(await canContinue({ shownId: "1" })).toBe(false);
    expect(await canContinue({ person: "a1a1a1a1" })).toBe(true);
  });

  it("closes the open pages also when signing out fails", async () => {
    // Arrange
    formCookie = JSON.stringify({ "42": "token-1", $: "1.token-1.a1a1a1a1~" });
    mockSignOut.mockRejectedValue(new Error("no session"));

    // Act
    await expect(logoutAction()).rejects.toThrow("no session");

    // Assert
    expect(formCookie).toContain("1.token-1.a1a1a1a1!~");
  });

  it("should pass the auth token to resolveFederatedLogoutUrl", async () => {
    const token = { provider: "keycloak", access_token: "token" };
    mockGetAuthJwtFromRequest.mockResolvedValue(token);

    await expect(logoutAction()).rejects.toThrow(`Redirect to ${SIGNIN_PATH}`);

    expect(mockResolveFederatedLogoutUrl).toHaveBeenCalledWith(token);
  });

  it("should redirect to signin when federated logout resolution throws", async () => {
    mockResolveFederatedLogoutUrl.mockImplementation(() => {
      throw new Error("resolver failed");
    });

    await expect(logoutAction()).rejects.toThrow(`Redirect to ${SIGNIN_PATH}`);

    expect(mockRedirect).toHaveBeenCalledWith(SIGNIN_PATH);
    expect(mockRedirect).not.toHaveBeenCalledWith("/app/signin");
  });

  it("should redirect to federated logout URL when available", async () => {
    const federatedLogoutUrl = "https://idp.example.com/logout";
    mockResolveFederatedLogoutUrl.mockReturnValue(federatedLogoutUrl);

    await expect(logoutAction()).rejects.toThrow(
      `Redirect to ${federatedLogoutUrl}`,
    );

    expect(mockRedirect).toHaveBeenCalledWith(federatedLogoutUrl);
    expect(mockRedirect).not.toHaveBeenCalledWith(SIGNIN_PATH);
  });
});
