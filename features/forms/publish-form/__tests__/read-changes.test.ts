import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "@/app/api/hub/v0/forms/[formId]/draft-changes/route";
import { auth } from "@/auth";
import { ownerHeaders } from "@/features/forms/edit-draft/owner-headers";
import {
  authorization,
  AuthorizationResult,
  Permissions,
} from "@/features/auth/authorization";
import { TelemetryLogger } from "@/features/telemetry";
import { ApiResult, EndatixApi } from "@/lib/endatix-api";

vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("@/features/auth/authorization", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/auth/authorization")>()),
  authorization: vi.fn(),
}));
vi.mock("@/features/telemetry", () => ({
  TelemetryLogger: { error: vi.fn(), warn: vi.fn() },
}));
vi.mock("@/lib/endatix-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/endatix-api")>()),
  EndatixApi: vi.fn(),
}));

const owned = ownerHeaders({ formId: "42", scope: '["1","7","42"]' });
const compare = vi.fn();
const checkAllPermissions = vi.fn();
const get = async (view: string) => {
  const url = `http://localhost/api/hub/v0/forms/42/draft-changes?view=${view}`;
  const params = Promise.resolve({ formId: "42" });
  return GET(new NextRequest(url, { headers: owned }), { params });
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(auth).mockResolvedValue({ accessToken: "token" } as never);
  checkAllPermissions.mockResolvedValue(AuthorizationResult.success());
  vi.mocked(authorization).mockResolvedValue({
    checkAllPermissions,
    getAuthorizationData: async () =>
      AuthorizationResult.success({ tenantId: "1", userId: "7" }),
  } as never);
  vi.mocked(EndatixApi).mockImplementation(function () {
    return { forms: { drafts: { compare } } } as never;
  });
  compare.mockResolvedValue(
    ApiResult.success({
      publishedNumber: 4,
      changes: [{ kind: "changed", path: "/title", before: "A", after: "B" }],
      publishedJson: '{"title":"A"}',
      draftJson: '{"title":"B"}',
      eTag: '"8"',
    }),
  );
});

describe("the changes route", () => {
  it("answers with the rows and the draft they are of, and never the surveys", async () => {
    // Act
    const response = await get("list");

    // Assert
    const body = await response.json();
    expect(body.draft).toEqual({ version: "8" });
    expect(body.changes.pages[0].rows).toEqual([
      {
        key: "changed /title",
        kind: "changed",
        subject: "",
        property: "title",
        before: "A",
        after: "B",
      },
    ]);
    expect(JSON.stringify(body)).not.toContain("draftJson");
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });

  it("answers with the changed lines", async () => {
    // Act
    const { changes } = await (await get("json")).json();

    // Assert
    expect(changes.hunks[0].lines).toContain('+  "title": "B"');
  });

  it("refuses without the permission to view the form", async () => {
    // Arrange
    checkAllPermissions.mockResolvedValue(AuthorizationResult.forbidden("No."));

    // Act
    const response = await get("list");

    // Assert
    expect(checkAllPermissions).toHaveBeenCalledWith([
      Permissions.Access.Hub,
      Permissions.Forms.View,
    ]);
    expect(response.status).toBe(403);
    expect(compare).not.toHaveBeenCalled();
  });

  it("answers instead of redirecting when the session is gone", async () => {
    // Arrange
    vi.mocked(auth).mockResolvedValue(null as never);

    // Act
    const response = await get("list");

    // Assert
    expect(response.status).toBe(401);
    expect((await response.json()).detail).toContain("signed out");
  });

  it("says when the form is not there", async () => {
    // Arrange
    compare.mockResolvedValue(
      ApiResult.notFoundError("No form.", { statusCode: 404 }),
    );

    // Act
    const response = await get("list");

    // Assert
    expect(response.status).toBe(404);
  });

  it.each([
    [400, ApiResult.validationError("Bad id.")],
    [401, ApiResult.authError("Signed out.")],
    [403, ApiResult.forbiddenError("No.")],
    [429, ApiResult.rateLimitError("Slow down.")],
    [503, ApiResult.serverError("Down.", { statusCode: 503 })],
  ])("answers %i for what the API refuses", async (status, refused) => {
    // Arrange
    compare.mockResolvedValue(refused);

    // Act
    const response = await get("list");

    // Assert
    expect(response.status).toBe(status);
  });

  it("answers a failure as every route does, with the API's support reference", async () => {
    // Arrange
    const details = { statusCode: 500, traceId: "00-plan-ref" };
    compare.mockResolvedValue(ApiResult.serverError("Down.", details));

    // Act
    const response = await get("json");

    // Assert
    expect(await response.json()).toMatchObject({
      title: "Internal Server Error",
      status: 500,
      detail: "Down.",
      traceId: "00-plan-ref",
    });
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(TelemetryLogger.error).toHaveBeenCalledOnce();
  });

  it.each([
    ["an answer that is no comparison", undefined],
    ["an answer that is no JSON", { statusCode: 200 }],
  ])("answers 502 for %s", async (_, details) => {
    // Arrange
    compare.mockResolvedValue(ApiResult.jsonParseError("Unreadable.", details));

    // Act
    const response = await get("list");

    // Assert
    expect(response.status).toBe(502);
    expect((await response.json()).detail).toBe("Unreadable.");
    expect(TelemetryLogger.error).toHaveBeenCalledOnce();
  });

  it("refuses a view it does not have", async () => {
    // Act
    const response = await get("all");

    // Assert
    expect(response.status).toBe(400);
  });
});
