import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiResult } from "@/lib/endatix-api";
import { Result } from "@/lib/result";

const { session, byToken } = vi.hoisted(() => ({
  session: vi.fn(),
  byToken: vi.fn(),
}));

vi.mock("@/auth", () => ({ auth: session }));
vi.mock("@/lib/endatix-api", async (original) => ({
  ...(await original<typeof import("@/lib/endatix-api")>()),
  EndatixApi: class {
    constructor(private readonly token?: string) {}
    submissions = {
      public: {
        getByToken: (formId: string, submissionToken: string) =>
          byToken(this.token, formId, submissionToken),
      },
    };
  },
}));

import { getPartialSubmissionUseCase } from "../get-partial-submission.use-case";

const submission = { id: "7", formId: "12" };
const tokenStore = { getToken: () => Result.success("abc123") } as never;

describe("getPartialSubmissionUseCase", () => {
  beforeEach(() => {
    byToken.mockResolvedValue(ApiResult.success(submission));
  });

  it("reads as the signed-in respondent, so a private form returns the version they started", async () => {
    // Arrange
    session.mockResolvedValue({ accessToken: "route-jwt" });

    // Act
    const result = await getPartialSubmissionUseCase({ formId: "12", tokenStore });

    // Assert
    expect(byToken).toHaveBeenCalledExactlyOnceWith("route-jwt", "12", "abc123");
    expect(result).toEqual(ApiResult.success(submission));
  });

  it("reads anonymously without a session", async () => {
    // Arrange
    session.mockResolvedValue(null);

    // Act
    await getPartialSubmissionUseCase({ formId: "12", tokenStore });

    // Assert
    expect(byToken).toHaveBeenCalledExactlyOnceWith(undefined, "12", "abc123");
  });
});
