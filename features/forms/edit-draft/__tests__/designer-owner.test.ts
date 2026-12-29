import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  GET as readCheck,
  POST as startCheck,
} from "@/app/api/hub/v0/forms/[formId]/check-run/route";
import { GET as readChanges } from "@/app/api/hub/v0/forms/[formId]/draft-changes/route";
import { GET as readRunning } from "@/app/api/hub/v0/forms/[formId]/running-publication/route";
import { GET as readWhoCanOpen } from "@/app/api/hub/v0/forms/[formId]/who-can-open/route";
import { auth } from "@/auth";
import {
  authorization,
  AuthorizationResult,
} from "@/features/auth/authorization";
import { Kind } from "@/lib/result";
import { checkDraftAction } from "../../publish-form/check-draft.action";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("@/features/auth/authorization", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/auth/authorization")>()),
  authorization: vi.fn(),
}));
vi.mock("@/features/telemetry", () => ({
  TelemetryLogger: { error: vi.fn(), warn: vi.fn() },
}));

const HEADER = "X-Designer-Scope";
/** Tenant 1, user 7, form 42. */
const scope = '["1","7","42"]';
const owned = { [HEADER]: encodeURIComponent(scope) };
const sent = vi.fn<typeof fetch>();
const getAuthorizationData = vi.fn();
const signIn = (tenantId: string, userId: string) =>
  getAuthorizationData.mockResolvedValue(
    AuthorizationResult.success({ tenantId, userId }),
  );

const params = { params: Promise.resolve({ formId: "42" }) };
const ask = (path: string, headers: Record<string, string>, body?: object) =>
  new NextRequest(`http://localhost/api/hub/v0/forms/42/${path}`, {
    headers: { ...headers, "Content-Type": "application/json" },
    ...(body && { method: "POST", body: JSON.stringify(body) }),
  });
type Headers = Record<string, string>;

const ROUTES: [string, (headers: Headers) => Promise<Response>, unknown][] = [
  [
    "start a check",
    (headers) =>
      startCheck(ask("check-run", headers, { version: "8" }), params),
    {
      status: 401,
      detail: expect.stringMatching(/another account.* to check it\.$/),
    },
  ],
  [
    "follow a check",
    (headers) => readCheck(ask("check-run?id=77", headers), params),
    {
      status: 401,
      detail: expect.stringMatching(/another account.* to check it\.$/),
    },
  ],
  [
    "read the changes",
    (headers) => readChanges(ask("draft-changes?view=list", headers), params),
    {
      status: 401,
      detail: expect.stringMatching(/another account.* to see its changes\.$/),
    },
  ],
  [
    "read who can open the form",
    (headers) => readWhoCanOpen(ask("who-can-open", headers), params),
    {
      status: 401,
      detail: expect.stringMatching(
        /another account.* to see who can open it\.$/,
      ),
    },
  ],
  [
    "look for a running publication",
    (headers) => readRunning(ask("running-publication", headers), params),
    null,
  ],
];

beforeEach(() => {
  vi.resetAllMocks();
  const granted = AuthorizationResult.success(true);
  vi.mocked(auth).mockResolvedValue({ accessToken: "token" } as never);
  vi.mocked(authorization).mockResolvedValue({
    checkAllPermissions: async () => granted,
    checkPermission: async () => granted,
    getAuthorizationData,
  } as never);
  signIn("1", "7");
  sent.mockImplementation(async () => Response.json({}));
  vi.stubEnv("ENDATIX_BASE_URL", "https://api.test");
  vi.stubGlobal("fetch", sent);
});

const OTHERS = [
  ["another account", "1", "8"],
  ["an account of another organization", "2", "7"],
] as const;

describe.each(OTHERS)(
  "a designer, after signing in with %s",
  (_, tenantId, userId) => {
    beforeEach(() => signIn(tenantId, userId));

    it.each(ROUTES)(
      "waits for the account that opened it to %s",
      async (_, call, answer) => {
        // Act
        const response = await call(owned);

        // Assert
        const body = await response.json();
        if (answer) expect(body).toMatchObject(answer);
        else expect(body).toBeNull();
        expect(sent).not.toHaveBeenCalled();
      },
    );

    it("asks for the account that opened it in Form Diagnostics", async () => {
      // Act
      const result = await checkDraftAction({ formId: "42", scope });

      // Assert
      expect(result).toMatchObject({
        kind: Kind.Error,
        message:
          "You are signed in to another account. Sign in to the one that opened this form to check it.",
      });
      expect(sent).not.toHaveBeenCalled();
    });
  },
);

describe.each(ROUTES)("a request to %s", (_, call) => {
  it("goes to the API for the account that opened the form", async () => {
    // Act
    await call(owned);

    // Assert
    expect(sent).toHaveBeenCalled();
  });

  it.each([
    ["no owner", {}],
    ["an empty owner", { [HEADER]: "" }],
    ["an owner that cannot be decoded", { [HEADER]: "%E0%A4%A" }],
  ])("asks for a reload with %s", async (_, headers) => {
    // Act
    const response = await call(headers as Headers);

    // Assert
    expect(response.status).toBe(400);
    expect((await response.json()).detail).toBe(
      "Reload the page and try again.",
    );
    expect(sent).not.toHaveBeenCalled();
  });

  it.each([
    ["an unknown owner", "designer"],
    ["the owner of another form", '["1","7","43"]'],
  ])("sends nothing on for %s", async (_, other) => {
    // Act
    await call({ [HEADER]: encodeURIComponent(other) });

    // Assert
    expect(sent).not.toHaveBeenCalled();
  });
});
