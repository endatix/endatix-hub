import { describe, expect, it, vi } from "vitest";
import { Result } from "@/lib/result";
import { requestFormDefinition } from "../request-form-definition";

const answerWith = (body: BodyInit, status = 200) =>
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(body, { status })),
  );

describe("requestFormDefinition", () => {
  it("returns the assistant's answer", async () => {
    // Arrange
    answerWith(JSON.stringify({ threadId: "4" }));

    // Act
    const result = await requestFormDefinition({ prompt: "Add a page" });

    // Assert
    expect(result).toEqual(Result.success({ threadId: "4" }));
  });

  it("passes on the reason of a refusal", async () => {
    // Arrange
    answerWith(JSON.stringify({ detail: "Prompt is required" }), 400);

    // Act
    const result = await requestFormDefinition({ prompt: "" });

    // Assert
    expect(result).toMatchObject({ message: "Prompt is required" });
  });

  it("says so when no answer arrives", async () => {
    // Arrange
    answerWith("<html>Bad gateway</html>", 502);

    // Act
    const result = await requestFormDefinition({ prompt: "Add a page" });

    // Assert
    expect(result).toMatchObject({
      message: "The assistant did not answer. Try again.",
    });
  });
});
