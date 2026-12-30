import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET, POST } from "@/app/api/hub/v0/forms/[formId]/check-run/route";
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

const check = vi.fn();
const owned = ownerHeaders({ formId: "42", scope: '["1","7","42"]' });
const get = vi.fn();
const checkAllPermissions = vi.fn();
const URL = "http://localhost/api/hub/v0/forms/42/check-run";
const params = Promise.resolve({ formId: "42" });
const post = (body: string, type = "application/json") =>
  POST(
    new NextRequest(URL, {
      method: "POST",
      body,
      headers: { ...owned, "content-type": type },
    }),
    { params },
  );
const run = { id: "70", mode: "check", status: "checking" };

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
    return { forms: { publications: { check, get } } } as never;
  });
  check.mockResolvedValue(ApiResult.success(run));
  get.mockResolvedValue(ApiResult.success(run));
});

describe("the check run route", () => {
  it("checks the draft the page has", async () => {
    // Act
    const response = await post(
      '{"version":"0","baselineToken":"b","refresh":true}',
    );

    // Assert
    expect(await response.json()).toEqual(run);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(check).toHaveBeenCalledWith(
      "42",
      { version: "0", baselineToken: "b" },
      { refresh: true },
    );
    expect(checkAllPermissions).toHaveBeenCalledWith([
      Permissions.Access.Hub,
      Permissions.Forms.Publish,
    ]);
  });

  it("reads the run again", async () => {
    // Act
    const response = await GET(
      new NextRequest(`${URL}?id=70`, { headers: owned }),
      { params },
    );

    // Assert
    expect(await response.json()).toEqual(run);
    expect(get).toHaveBeenCalledWith("42", "70");
  });

  it.each([
    ["another origin's form", '{"version":"3"}', "text/plain"],
    ["no version", "{}", "application/json"],
    ["no JSON", "{", "application/json"],
  ])("refuses %s", async (_, body, type) => {
    // Act
    const response = await post(body, type);

    // Assert
    expect(response.status).toBe(400);
    expect(check).not.toHaveBeenCalled();
  });

  it("starts nothing without the grant", async () => {
    // Arrange
    checkAllPermissions.mockResolvedValue(AuthorizationResult.forbidden());

    // Act
    const response = await post('{"version":"3"}');

    // Assert
    expect(response.status).toBe(403);
    expect(check).not.toHaveBeenCalled();
  });

  it.each([
    [403, { accessToken: "token" }],
    [401, null],
  ])("shows no run to someone it answers %i", async (status, session) => {
    // Arrange
    vi.mocked(auth).mockResolvedValue(session as never);
    checkAllPermissions.mockResolvedValue(AuthorizationResult.forbidden());

    // Act
    const response = await GET(
      new NextRequest(`${URL}?id=70`, { headers: owned }),
      { params },
    );

    // Assert
    expect(response.status).toBe(status);
    expect(get).not.toHaveBeenCalled();
  });

  it("passes on what the API refuses", async () => {
    // Arrange
    check.mockResolvedValue(
      ApiResult.preconditionFailed("Moved.", { statusCode: 412 }),
    );

    // Act
    const response = await post('{"version":"3"}');

    // Assert
    expect(response.status).toBe(412);
  });

  const read = () =>
    GET(new NextRequest(`${URL}?id=70`, { headers: owned }), { params });
  it.each([
    ["starting", check, () => post('{"version":"3"}')],
    ["reading", get, read],
  ])("logs a failure of %s a run", async (_, call, ask) => {
    // Arrange
    call.mockResolvedValue(ApiResult.serverError("Down.", { statusCode: 503 }));

    // Act
    const response = await ask();

    // Assert
    expect(response.status).toBe(503);
    expect(TelemetryLogger.error).toHaveBeenCalledOnce();
  });

  it("does not log a run that is not there", async () => {
    // Arrange
    get.mockResolvedValue(ApiResult.notFoundError("No run."));

    // Act
    const response = await read();

    // Assert
    expect(response.status).toBe(404);
    expect(TelemetryLogger.error).not.toHaveBeenCalled();
  });

  it.each([undefined, { statusCode: 200 }])(
    "answers 502 for a run it can't read (%o)",
    async (details) => {
      // Arrange
      get.mockResolvedValue(ApiResult.jsonParseError("Unreadable.", details));

      // Act
      const response = await read();

      // Assert
      expect(response.status).toBe(502);
      expect(TelemetryLogger.error).toHaveBeenCalledOnce();
    },
  );
});
