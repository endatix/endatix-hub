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
  const tooLarge = JSON.stringify({ prompt: "é".repeat(10_500_000) });
  const streamed = (text: string) =>
    new Request("http://hub.test/define-form", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: new Blob([text]).stream(),
      duplex: "half",
    } as RequestInit);

  it.each([
    ["says its size", () => post(tooLarge)],
    ["does not say its size", () => POST(streamed(tooLarge))],
  ])("refuses a request over 20 MB that %s", async (_, send) => {
    // Act
    const response = await send();

    // Assert
    expect(response.status).toBe(413);
    expect((await response.json()).detail).toMatch(/too large/);
    expect(mocks.defineForm).not.toHaveBeenCalled();
  });

  it("stops reading a request at the limit", async () => {
    // Arrange
    const chunk = new Uint8Array(1_000_000).fill(32);
    let read = 0;
    const endless = new ReadableStream({
      pull(controller) {
        if (++read > 100) controller.close();
        else controller.enqueue(chunk);
      },
    });

    // Act
    const response = await POST(
      new Request("http://hub.test/define-form", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: endless,
        duplex: "half",
      } as RequestInit),
    );

    // Assert
    expect(response.status).toBe(413);
    expect(read).toBeLessThan(30);
  });

  it("keeps characters that a chunk splits", async () => {
    // Arrange
    const bytes = new TextEncoder().encode(JSON.stringify({ prompt: "é" }));
    const split = bytes.indexOf(0xc3) + 1;
    const body = new ReadableStream({
      start(controller) {
        controller.enqueue(bytes.slice(0, split));
        controller.enqueue(bytes.slice(split));
        controller.close();
      },
    });

    // Act
    await POST(
      new Request("http://hub.test/define-form", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
        duplex: "half",
      } as RequestInit),
    );

    // Assert
    expect(mocks.defineForm.mock.lastCall![0]).toMatchObject({ prompt: "é" });
  });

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
