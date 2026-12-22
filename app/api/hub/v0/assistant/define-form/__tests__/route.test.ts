import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthorizationResult } from "@/features/auth/authorization/domain/authorization-result";
import { Permissions } from "@/features/auth/authorization/domain/permissions";
import { ApiResult } from "@/lib/endatix-api";

const mocks = vi.hoisted(() => ({
  checkAllPermissions: vi.fn(),
  defineForm: vi.fn(),
}));

vi.mock("@/auth", () => ({
  auth: vi.fn(async () => ({ accessToken: "token" })),
}));
vi.mock("@/features/auth/authorization", () => ({
  authorization: vi.fn(async () => ({
    checkAllPermissions: mocks.checkAllPermissions,
  })),
}));
vi.mock("@/features/analytics/posthog/server", () => ({
  trackEvent: vi.fn(),
  trackException: vi.fn(),
}));
vi.mock("@/lib/endatix-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/endatix-api")>()),
  EndatixApi: class {
    agents = { defineForm: mocks.defineForm };
  },
}));

import { POST } from "../route";

const answer = {
  userPrompt: { id: "1", content: "Add a page" },
  agentResponse: { id: "2", content: "Done.", definition: "{}" },
  agentId: "3",
  threadId: "4",
};
const post = (body: string, type = "application/json") =>
  POST(
    new Request("http://hub.test/define-form", {
      method: "POST",
      headers: { "Content-Type": type },
      body,
    }),
  );

beforeEach(() => {
  mocks.checkAllPermissions.mockResolvedValue(AuthorizationResult.success());
  mocks.defineForm.mockResolvedValue(ApiResult.success(answer));
});

describe("POST define-form", () => {
  it("answers with the assistant's survey", async () => {
    // Act
    const response = await post(JSON.stringify({ prompt: "Add a page" }));

    // Assert
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(answer);
    expect(mocks.checkAllPermissions).toHaveBeenCalledWith([
      Permissions.Access.Hub,
    ]);
  });

  it("refuses someone who may not use the Hub, without asking the assistant", async () => {
    // Arrange
    mocks.checkAllPermissions.mockResolvedValue(
      AuthorizationResult.forbidden(),
    );

    // Act
    const response = await post(JSON.stringify({ prompt: "Add a page" }));

    // Assert
    expect(response.status).toBe(403);
    expect(mocks.defineForm).not.toHaveBeenCalled();
  });

  it("refuses a form or text post, which another site could send", async () => {
    // Act
    const response = await post(JSON.stringify({ prompt: "Hi" }), "text/plain");

    // Assert
    expect(response.status).toBe(400);
    expect(mocks.defineForm).not.toHaveBeenCalled();
  });

  it.each([
    ["a body that is not JSON", "{", "Invalid JSON body"],
    [
      "an empty prompt",
      JSON.stringify({ prompt: "" }),
      "Validation failed: Prompt is required",
    ],
  ])("refuses %s", async (_, body, detail) => {
    // Act
    const response = await post(body);

    // Assert
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ detail });
    expect(mocks.defineForm).not.toHaveBeenCalled();
  });
});
