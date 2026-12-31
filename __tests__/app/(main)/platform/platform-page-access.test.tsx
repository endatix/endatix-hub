import type { Session } from "next-auth";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { auth } from "@/auth";
import { getAuthDataForCurrentUser } from "@/features/auth/authorization/application/authorization-data.provider";
import { AuthorizationResult } from "@/features/auth/authorization/domain/authorization-result";
import { SystemRoles } from "@/features/auth/authorization/domain/system-roles";

const { apiCreated } = vi.hoisted(() => ({ apiCreated: vi.fn() }));

vi.mock("@/auth", () => ({ auth: vi.fn() }));

vi.mock(
  "@/features/auth/authorization/application/authorization-data.provider",
  () => ({ getAuthDataForCurrentUser: vi.fn() }),
);

vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  connection: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  notFound: vi.fn(),
  redirect: vi.fn((href: string) => {
    throw new Error(`REDIRECT:${href}`);
  }),
}));

vi.mock("@/lib/endatix-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/endatix-api")>()),
  EndatixApi: class {
    constructor() {
      apiCreated();
    }
  },
}));

vi.mock("@/lib/feature-flags/flags", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/feature-flags/flags")>()),
  tenantManagementFlag: vi.fn().mockResolvedValue(true),
  saasManagementFlag: vi.fn().mockResolvedValue(true),
}));

type Page = (props: Record<string, never>) => Promise<unknown>;

const pages: [string, () => Promise<{ default: Page }>][] = [
  ["/platform", () => import("@/app/(main)/platform/page")],
  ["/platform/tenants", () => import("@/app/(main)/platform/tenants/page")],
  [
    "/platform/signup-requests",
    () => import("@/app/(main)/platform/signup-requests/page"),
  ],
  ["/platform/admins", () => import("@/app/(main)/platform/admins/page")],
  [
    "/platform/configuration/auth",
    () => import("@/app/(main)/platform/configuration/auth/page"),
  ],
  [
    "/platform/configuration/email",
    () => import("@/app/(main)/platform/configuration/email/page"),
  ],
  [
    "/platform/configuration/storage",
    () => import("@/app/(main)/platform/configuration/storage/page"),
  ],
  [
    "/platform/configuration/environment",
    () => import("@/app/(main)/platform/configuration/environment/page"),
  ],
  ["/platform/terms", () => import("@/app/(main)/platform/terms/page")],
  ["/platform/privacy", () => import("@/app/(main)/platform/privacy/page")],
] as unknown as [string, () => Promise<{ default: Page }>][];

function givenCaller(result: unknown, session: Session | null) {
  vi.mocked(auth).mockResolvedValue(session as never);
  vi.mocked(getAuthDataForCurrentUser).mockReturnValue(
    vi.fn().mockResolvedValue(result),
  );
}

describe.each(pages)("%s", (_address, load) => {
  beforeEach(() => {
    apiCreated.mockClear();
  });

  it("sends a signed-out visitor to sign in without reading data", async () => {
    // Arrange
    givenCaller(AuthorizationResult.unauthenticated(), null);
    const { default: page } = await load();

    // Act
    const rendering = page({});

    // Assert
    await expect(rendering).rejects.toThrow("REDIRECT:/signin");
    expect(apiCreated).not.toHaveBeenCalled();
  });

  it("refuses an organization admin without reading data", async () => {
    // Arrange
    givenCaller(
      AuthorizationResult.success({
        userId: "7",
        tenantId: "1",
        roles: [SystemRoles.Admin],
        permissions: [],
        isAdmin: true,
        cachedAt: "",
        expiresAt: "",
        eTag: "",
      }),
      { user: { id: "7" }, accessToken: "token" } as Session,
    );
    const { default: page } = await load();

    // Act
    const rendering = page({});

    // Assert
    await expect(rendering).rejects.toThrow("REDIRECT:/unauthorized");
    expect(apiCreated).not.toHaveBeenCalled();
  });
});
