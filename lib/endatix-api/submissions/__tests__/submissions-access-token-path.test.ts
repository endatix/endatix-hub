import { describe, expect, it, vi } from "vitest";
import type { EndatixApi } from "../../endatix-api";
import { ApiResult, isValidationError } from "../../shared/api-result";
import { Submissions } from "../submissions";

const FORM_ID = "1525035735390879744";
const BASE = `/forms/${FORM_ID}/submissions/by-access-token`;

function submissionsWith() {
  const get = vi.fn().mockResolvedValue(ApiResult.success({ id: "1" }));
  const patch = vi.fn().mockResolvedValue(ApiResult.success({ id: "1" }));
  const submissions = new Submissions({ get, patch } as unknown as EndatixApi);
  return { get, patch, submissions };
}

describe("Submissions.public access-token paths", () => {
  it("keeps a real access token unchanged in the path", async () => {
    // Arrange
    const token = "submission-123.1893456000.s.stamp~sig";
    const { get, patch, submissions } = submissionsWith();

    // Act
    await submissions.public.getByAccessToken(FORM_ID, token);
    await submissions.public.updateByAccessToken(FORM_ID, token, {});

    // Assert
    expect(get).toHaveBeenCalledWith(`${BASE}/${token}`, {
      requireAuth: false,
    });
    expect(patch.mock.calls[0][0]).toBe(`${BASE}/${token}`);
  });

  it.each(["../../admin", "a/b", "a?x=1", "a#b"])(
    "encodes %s into one path segment",
    async (token) => {
      // Arrange
      const { get, patch, submissions } = submissionsWith();
      const encoded = encodeURIComponent(token);

      // Act
      await submissions.public.getByAccessToken(FORM_ID, token);
      await submissions.public.updateByAccessToken(FORM_ID, token, {});

      // Assert
      expect(get.mock.calls[0][0]).toBe(`${BASE}/${encoded}`);
      expect(patch.mock.calls[0][0]).toBe(`${BASE}/${encoded}`);
      expect(encoded).not.toMatch(/[/?#]/);
    },
  );

  it.each([".", ".."])(
    "refuses the dot segment %s before any request",
    async (token) => {
      // Arrange
      const { get, patch, submissions } = submissionsWith();

      // Act
      const read = await submissions.public.getByAccessToken(FORM_ID, token);
      const update = await submissions.public.updateByAccessToken(
        FORM_ID,
        token,
        {},
      );

      // Assert
      expect(isValidationError(read)).toBe(true);
      expect(isValidationError(update)).toBe(true);
      expect(get).not.toHaveBeenCalled();
      expect(patch).not.toHaveBeenCalled();
    },
  );
});
