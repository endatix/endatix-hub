import { beforeEach, describe, expect, it, vi } from "vitest";
import { refresh } from "next/cache";
import { ApiResult, EndatixApi } from "@/lib/endatix-api";
import { saasManagementFlag } from "@/lib/feature-flags/flags";
import { ServerActionState } from "@/lib/utils/zod-error-utils";
import { submitSignupRequestAction } from "../submit-signup-request.action";
import {
  TERMS_CHANGED,
  TERMS_REQUIRED_MESSAGE,
} from "@/features/legal/agree-terms/terms-refusal";

vi.mock("next/cache", () => ({ refresh: vi.fn() }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "user-agent": "Browser/1.0" }),
}));

vi.mock("@/lib/feature-flags/flags", () => ({
  saasManagementFlag: vi.fn(),
}));

vi.mock("@/lib/endatix-api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/endatix-api")>();

  return {
    ...actual,
    EndatixApi: vi.fn(),
  };
});

vi.mock("@/features/telemetry", () => ({
  TelemetryLogger: {
    error: vi.fn(),
  },
}));

function signupFormData(values: Record<string, string>): FormData {
  const formData = new FormData();
  for (const [key, value] of Object.entries(values)) {
    formData.set(key, value);
  }
  return formData;
}

describe("submitSignupRequestAction", () => {
  const createSignup = vi.fn();
  const emptyState = ServerActionState.emptyState();

  beforeEach(() => {
    delete process.env.POSTHOG_PROJECT_TOKEN;
    vi.mocked(saasManagementFlag).mockResolvedValue(true);
    vi.mocked(EndatixApi).mockImplementation(function () {
      return { signupRequests: { create: createSignup } } as never;
    });
    createSignup.mockResolvedValue(
      ApiResult.success({ message: "Request received." }),
    );
  });

  it("does not call the API when signup is disabled", async () => {
    // Arrange
    vi.mocked(saasManagementFlag).mockResolvedValue(false);

    // Act
    const state = await submitSignupRequestAction(
      emptyState,
      signupFormData({ email: "jane@example.com" }),
    );

    // Assert
    expect(createSignup).not.toHaveBeenCalled();
    expect(state.isSuccess).toBe(false);
    expect(state.message).toBe("Signup is not enabled for this environment.");
  });

  it("sends the trimmed request and returns the API message", async () => {
    // Arrange
    const formData = signupFormData({
      email: " jane@example.com ",
      companyName: " Acme ",
    });

    // Act
    const state = await submitSignupRequestAction(emptyState, formData);

    // Assert
    expect(createSignup).toHaveBeenCalledWith(
      {
        email: "jane@example.com",
        companyName: "Acme",
      },
      "Browser/1.0",
    );
    expect(state).toEqual({ isSuccess: true, message: "Request received." });
  });

  it("sends a null company name when the field is blank", async () => {
    // Arrange
    const formData = signupFormData({
      email: "jane@example.com",
      companyName: "  ",
    });

    // Act
    await submitSignupRequestAction(emptyState, formData);

    // Assert
    expect(createSignup).toHaveBeenCalledWith(
      {
        email: "jane@example.com",
        companyName: null,
      },
      "Browser/1.0",
    );
  });

  it("returns an email field error and keeps the typed values", async () => {
    // Arrange
    const formData = signupFormData({
      email: "not-an-email",
      companyName: "Acme",
    });

    // Act
    const state = await submitSignupRequestAction(emptyState, formData);

    // Assert
    expect(createSignup).not.toHaveBeenCalled();
    expect(state.isSuccess).toBe(false);
    expect(state.errors?.email).toEqual(["Enter a valid email address."]);
    expect(state.data).toEqual({ email: "not-an-email", companyName: "Acme" });
  });

  it("returns the API failure message and keeps the typed values", async () => {
    // Arrange
    createSignup.mockResolvedValue(
      ApiResult.rateLimitError("Too many requests."),
    );
    const formData = signupFormData({
      email: "jane@example.com",
      companyName: "Acme",
    });

    // Act
    const state = await submitSignupRequestAction(emptyState, formData);

    // Assert
    expect(state.isSuccess).toBe(false);
    expect(state.message).toBe("Too many requests.");
    expect(state.errors).toBeUndefined();
    expect(state.data).toEqual({
      email: "jane@example.com",
      companyName: "Acme",
    });
  });

  it("strips PostHog ids when the project token is unset", async () => {
    // Arrange
    const formData = signupFormData({
      email: "jane@example.com",
      companyName: "Acme",
      postHogDistinctId: "anon-1",
      postHogSessionId: "sess-1",
    });

    // Act
    await submitSignupRequestAction(emptyState, formData);

    // Assert
    expect(createSignup).toHaveBeenCalledWith(
      {
        email: "jane@example.com",
        companyName: "Acme",
      },
      "Browser/1.0",
    );
  });

  it("forwards PostHog ids when the project token is set", async () => {
    // Arrange
    process.env.POSTHOG_PROJECT_TOKEN = "phc_test";
    const formData = signupFormData({
      email: "jane@example.com",
      companyName: "",
      postHogDistinctId: "anon-1",
      postHogSessionId: "sess-1",
    });

    // Act
    await submitSignupRequestAction(emptyState, formData);

    // Assert
    expect(createSignup).toHaveBeenCalledWith(
      {
        email: "jane@example.com",
        companyName: null,
        postHogDistinctId: "anon-1",
        postHogSessionId: "sess-1",
      },
      "Browser/1.0",
    );
  });

  it("drops a PostHog id longer than 200 characters", async () => {
    // Arrange
    process.env.POSTHOG_PROJECT_TOKEN = "phc_test";
    const formData = signupFormData({
      email: "jane@example.com",
      postHogDistinctId: "a".repeat(201),
      postHogSessionId: "sess-1",
    });

    // Act
    await submitSignupRequestAction(emptyState, formData);

    // Assert
    expect(createSignup).toHaveBeenCalledWith(
      {
        email: "jane@example.com",
        companyName: null,
        postHogSessionId: "sess-1",
      },
      "Browser/1.0",
    );
  });

  it("skips the API when the honeypot is filled", async () => {
    // Arrange
    const formData = signupFormData({
      email: "bot@example.com",
      website: "spam",
    });

    // Act
    const state = await submitSignupRequestAction(emptyState, formData);

    // Assert
    expect(createSignup).not.toHaveBeenCalled();
    expect(state.isSuccess).toBe(true);
  });

  it("sends the ticked Terms number with the visitor's browser", async () => {
    // Act
    await submitSignupRequestAction(
      emptyState,
      signupFormData({ email: "jane@example.com", acceptedTermsNumber: "3" }),
    );

    // Assert
    expect(createSignup).toHaveBeenCalledWith(
      expect.objectContaining({ acceptedTermsNumber: 3 }),
      "Browser/1.0",
    );
  });

  it("sends no Terms number when the form has no box", async () => {
    // Act
    await submitSignupRequestAction(
      emptyState,
      signupFormData({ email: "jane@example.com" }),
    );

    // Assert
    expect(createSignup.mock.calls[0][0]).not.toHaveProperty(
      "acceptedTermsNumber",
    );
  });

  it.each([
    [ApiResult.httpStatusError(409, "Not the current Terms."), TERMS_CHANGED],
    [
      ApiResult.validationError("Agree.", "terms_required"),
      TERMS_REQUIRED_MESSAGE,
    ],
  ])(
    "shows the current Terms and keeps what was typed when the API refuses over them",
    async (refusal, message) => {
      // Arrange
      createSignup.mockResolvedValue(refusal);

      // Act
      const state = await submitSignupRequestAction(
        emptyState,
        signupFormData({
          email: "jane@example.com",
          companyName: "Acme",
          acceptedTermsNumber: "2",
        }),
      );

      // Assert
      expect(refresh).toHaveBeenCalled();
      expect(state.message).toBe(message);
      expect(state.data).toEqual({
        email: "jane@example.com",
        companyName: "Acme",
      });
    },
  );

  it("does not refresh the page for any other failure", async () => {
    // Arrange
    createSignup.mockResolvedValue(ApiResult.serverError("Boom."));

    // Act
    await submitSignupRequestAction(
      emptyState,
      signupFormData({ email: "jane@example.com" }),
    );

    // Assert
    expect(refresh).not.toHaveBeenCalled();
  });
});
