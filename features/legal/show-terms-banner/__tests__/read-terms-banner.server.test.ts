import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiResult } from "@/lib/endatix-api/shared/api-result";
import { readTermsBanner } from "../read-terms-banner.server";

const { standingMock, enabledMock } = vi.hoisted(() => ({
  standingMock: vi.fn(),
  enabledMock: vi.fn(),
}));

vi.mock("@/lib/feature-flags/flags", () => ({
  termsAcceptanceEnabled: enabledMock,
}));

vi.mock("@/lib/endatix-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/endatix-api")>()),
  EndatixApi: class {
    legal = { getStanding: standingMock };
  },
}));

const current = {
  number: 3,
  change: "material",
  textHash: "ab12",
  effectiveAt: "2027-02-01T00:00:00Z",
};

function standing(overrides: Record<string, unknown> = {}) {
  return ApiResult.success({
    pending: "material",
    current,
    lastAcceptedNumber: 2,
    inForce: false,
    canAccept: true,
    ...overrides,
  });
}

describe("readTermsBanner", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    enabledMock.mockResolvedValue(true);
  });

  it("shows a tenant Admin the pending material version", async () => {
    standingMock.mockResolvedValue(standing());

    await expect(readTermsBanner("token")).resolves.toEqual({
      number: 3,
      effectiveAt: "2027-02-01T00:00:00Z",
      tenantId: "",
    });
  });

  it("names the token's tenant", async () => {
    standingMock.mockResolvedValue(standing());
    const payload = Buffer.from(JSON.stringify({ tid: "1584" })).toString(
      "base64url",
    );

    await expect(
      readTermsBanner(`e30.${payload}.signature`),
    ).resolves.toMatchObject({ tenantId: "1584" });
  });

  it.each(["minor", "none", "unavailable"])(
    "shows nothing while pending is %s",
    async (pending) => {
      standingMock.mockResolvedValue(standing({ pending }));

      await expect(readTermsBanner("token")).resolves.toBeNull();
    },
  );

  it("shows nothing to a member who cannot accept", async () => {
    standingMock.mockResolvedValue(standing({ canAccept: false }));

    await expect(readTermsBanner("token")).resolves.toBeNull();
  });

  it("shows nothing when the standing cannot be read", async () => {
    standingMock.mockResolvedValue(
      ApiResult.serverError("Service unavailable"),
    );

    await expect(readTermsBanner("token")).resolves.toBeNull();
  });

  it("calls nothing while the flags are off", async () => {
    enabledMock.mockResolvedValue(false);

    await expect(readTermsBanner("token")).resolves.toBeNull();
    expect(standingMock).not.toHaveBeenCalled();
  });
});
