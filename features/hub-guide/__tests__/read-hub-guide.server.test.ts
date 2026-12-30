import type { Session } from "next-auth";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiResult } from "@/lib/endatix-api";
import { readHubGuide } from "../read-hub-guide.server";

const getHubGuide = vi.hoisted(() => vi.fn());
const allowed = vi.hoisted(() => ({ now: [] as string[], fails: false }));

vi.mock("@/lib/endatix-api", async (original) => ({
  ...(await original<object>()),
  EndatixApi: class {
    myAccount = { getHubGuide };
  },
}));
vi.mock("@/features/auth/authorization", async () => ({
  ...(await import("@/features/auth/authorization/domain/permissions")),
  authorization: async () => ({
    evaluatePermissions: async (names: string[]) => ({
      success: !allowed.fails,
      data: Object.fromEntries(
        names.map((name) => [name, allowed.now.includes(name)]),
      ),
    }),
  }),
}));

const SESSION = { accessToken: "token" } as Session;

describe("readHubGuide", () => {
  beforeEach(() => {
    getHubGuide.mockReset();
    allowed.now = ["forms.edit", "forms.create"];
    allowed.fails = false;
  });

  it("keeps what is known when the permissions cannot be read", async () => {
    // Arrange
    getHubGuide.mockResolvedValue(ApiResult.success({ seenEdition: 0 }));
    allowed.fails = true;

    // Act
    const guide = await readHubGuide(SESSION);

    // Assert
    expect(guide).toBeUndefined();
  });

  it.each([0, 3, null])("keeps a recorded edition of %s", async (edition) => {
    // Arrange
    getHubGuide.mockResolvedValue(ApiResult.success({ seenEdition: edition }));

    // Act
    const guide = await readHubGuide(SESSION);

    // Assert
    expect(guide).toEqual({
      seenEdition: edition,
      canEditForms: true,
      checklist: null,
      canGetStarted: false,
    });
  });

  it("knows someone who cannot edit forms", async () => {
    // Arrange
    getHubGuide.mockResolvedValue(ApiResult.success({ seenEdition: 0 }));
    allowed.now = [];

    // Act
    const guide = await readHubGuide(SESSION);

    // Assert
    expect(guide?.canEditForms).toBe(false);
  });

  it("keeps the steps it knows in their order, with the form for a sample response", async () => {
    // Arrange
    getHubGuide.mockResolvedValue(
      ApiResult.success({
        seenEdition: null,
        checklist: [
          { step: "AddResponse", done: false, formId: "1585116883764379648" },
          { step: "SomethingNewer", done: false },
          { step: "PublishForm", done: true, formId: null },
        ],
      }),
    );

    // Act
    const guide = await readHubGuide(SESSION);

    // Assert
    expect(guide?.checklist).toEqual([
      { step: "PublishForm", done: true },
      { step: "AddResponse", done: false, formId: "1585116883764379648" },
    ]);
  });

  it.each([
    ["may create forms", null, ["forms.create"], true],
    ["may publish forms", null, ["forms.publish"], true],
    ["may invite people", null, ["tenant.users.invite"], true],
    [
      "may add sample responses",
      null,
      ["submissions.create.onbehalf", "forms.test"],
      true,
    ],
    ["may do no step", null, ["forms.edit", "forms.test"], false],
    ["uses an API without a checklist", undefined, ["forms.create"], false],
  ])(
    "decides on Get started for someone who %s",
    async (_who, checklist, permissions, expected) => {
      // Arrange
      getHubGuide.mockResolvedValue(
        ApiResult.success({ seenEdition: 0, checklist }),
      );
      allowed.now = permissions;

      // Act
      const guide = await readHubGuide(SESSION);

      // Assert
      expect(guide?.canGetStarted).toBe(expected);
    },
  );

  it.each([
    ["a session without a record", ApiResult.success(null)],
    ["an older API", ApiResult.notFoundError("Not found", { statusCode: 404 })],
  ])("shows nothing for %s", async (_who, answer) => {
    // Arrange
    getHubGuide.mockResolvedValue(answer);

    // Act
    const guide = await readHubGuide(SESSION);

    // Assert
    expect(guide).toBeNull();
  });

  it("tells an API that cannot be reached from a session without a record", async () => {
    // Arrange
    getHubGuide.mockResolvedValue(ApiResult.networkError("offline"));

    // Act
    const guide = await readHubGuide(SESSION);

    // Assert
    expect(guide).toBeUndefined();
  });

  it("does not ask the API without a signed-in person", async () => {
    // Act
    const guide = await readHubGuide(null);

    // Assert
    expect(guide).toBeNull();
    expect(getHubGuide).not.toHaveBeenCalled();
  });
});
