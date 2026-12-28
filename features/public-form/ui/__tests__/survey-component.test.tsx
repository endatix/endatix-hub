import React from "react";
import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SurveyComponent from "../survey-component";
import { CompleteEvent, HtmlConditionItem, SurveyModel } from "survey-core";
import "survey-core/i18n/german";
import { ApiResult } from "@/lib/endatix-api";
import { useSubmissionQueue } from "../../application/submission-queue";
import { FormRuntimeProvider } from "@/lib/form-runtime/form-runtime.context";
import { DEFAULT_FILL_BACKGROUND_COLOR } from "@/features/embed-form/height-mode";
import { getReCaptchaToken } from "@/features/recaptcha/infrastructure/recaptcha-client";
import { recaptchaConfig } from "@/features/recaptcha/recaptcha-config";

const FAILURE_TITLE =
  "<h3>An error occurred and we could not save the results.</h3>";
const PENDING_TITLE = "<h3>The results are being saved on the server...</h3>";

function cssColor(value: string): string {
  const probe = document.createElement("div");
  probe.style.backgroundColor = value;
  return probe.style.backgroundColor;
}

// --- HOIST MOCK FUNCTIONS ---
// All mock functions must be hoisted so they're available in vi.mock factories
const {
  mockSubmitPublicForm,
  mockEnqueueSubmission,
  mockUseRecordOpen,
  mockClearQueue,
  mockWaitForInFlightPartial,
  mockUseSurveyModel,
  mockSendEmbedMessage,
  mockGetEmbedMessagingContext,
  mockUseSurveyTheme,
  mockUseStorageWithSurvey,
} = vi.hoisted(() => ({
  mockSubmitPublicForm: vi.fn(),
  mockEnqueueSubmission: vi.fn(),
  mockUseRecordOpen: vi.fn(),
  mockClearQueue: vi.fn().mockImplementation(() => {
    // This will be called synchronously, so we can add logging if needed
  }),
  mockWaitForInFlightPartial: vi.fn().mockResolvedValue(undefined),
  mockUseSurveyModel: vi.fn(),
  mockSendEmbedMessage: vi.fn(),
  mockGetEmbedMessagingContext: vi.fn(() => ({})),
  mockUseSurveyTheme: vi.fn(
    (..._args: unknown[]): { theme: unknown; error: unknown } => ({
      theme: undefined,
      error: null,
    }),
  ),
  mockUseStorageWithSurvey: vi.fn((..._args: unknown[]) => ({
    registerStorageHandlers: vi.fn(() => () => {}),
    isStorageReady: true,
  })),
}));

// --- MOCK DEPENDENCIES ---

vi.mock("@/features/public-form/application/submit-public-form", () => ({
  submitPublicForm: mockSubmitPublicForm,
}));

vi.mock("../../application/submission-queue", () => {
  return {
    useRecordOpen: mockUseRecordOpen,
    submissionQueue: { forgetUnsavedAnswers: vi.fn() },
    useSubmissionQueue: vi.fn(() => ({
      enqueueSubmission: mockEnqueueSubmission,
      sendSubmit: (_data: unknown, send: () => unknown) => send(),
      clearQueue: mockClearQueue,
      waitForInFlightPartial: mockWaitForInFlightPartial,
    })),
  };
});

vi.mock("../use-survey-model.hook", () => ({
  useSurveyModel: (...args: unknown[]) => mockUseSurveyModel(...args),
}));

vi.mock("@/features/embed-form", () => ({
  useSurveyEmbedBehavior: vi.fn(() => ({
    sendEmbedMessage: mockSendEmbedMessage,
    registerEmbedHandlers: vi.fn(() => () => {}),
  })),
}));

vi.mock("@/features/embed-form/ui/embed-messaging-context", () => ({
  getEmbedMessagingContext: () => mockGetEmbedMessagingContext(),
}));

vi.mock("@/features/analytics/posthog/client", () => ({
  useTrackEvent: vi.fn(() => ({ trackException: vi.fn() })),
  captureException: vi.fn(),
}));

vi.mock("@/features/asset-storage/client", () => ({
  RichTextImageDisplay: ({ children }: React.PropsWithChildren) => children,
  useRespondentImagePass: () => undefined,
  useStorageWithSurvey: mockUseStorageWithSurvey,
}));

vi.mock("../use-survey-theme.hook", () => ({
  useSurveyTheme: (...args: unknown[]) => mockUseSurveyTheme(...args),
}));

vi.mock("../language-selector", () => ({
  LanguageSelector: () => <div>Language Selector</div>,
}));

vi.mock("@/features/recaptcha/infrastructure/recaptcha-client", () => ({
  getReCaptchaToken: vi.fn(() => Promise.resolve("mock-recaptcha-token")),
}));

vi.mock("@/features/recaptcha/recaptcha-config", () => ({
  recaptchaConfig: {
    isReCaptchaEnabled: vi.fn(() => false),
    ACTIONS: { SUBMIT_FORM: "submit_form" },
  },
}));

vi.mock("@/lib/survey-features/rich-text", () => ({
  useRichText: vi.fn(),
}));

vi.mock("../application/use-search-params-variables.hook", () => ({
  useSearchParamsVariables: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useSearchParams: vi.fn(() => new URLSearchParams()),
  useRouter: vi.fn(() => ({
    replace: vi.fn(),
    push: vi.fn(),
  })),
}));

vi.mock("next/headers", () => ({
  cookies: vi.fn(),
}));

vi.mock("next/server", () => ({}));

vi.mock("@/features/auth", () => ({
  getSession: vi.fn().mockResolvedValue(null),
  ANONYMOUS_SESSION: {},
}));

vi.mock("next-auth/react", () => ({
  useSession: vi.fn(() => ({ data: null, status: "unauthenticated" })),
}));

vi.mock("@/lib/endatix-api/public/forms/form-access-token.client", () => ({
  buildFormAccessTokenBody: vi.fn(() => ({})),
  createFormAccessToken: vi.fn().mockResolvedValue({
    success: true,
    data: {
      token: "test-form-access-jwt",
      expiresAtUtc: new Date(Date.now() + 3_600_000).toISOString(),
    },
  }),
}));

vi.mock("survey-react-ui", () => ({
  // Real embeds render `.sd-root-modern` (SurveyJS itself); the fill-mode
  // paint effect queries for it, so tests need it present too, or every
  // test would silently only exercise the DEFAULT_FILL_BACKGROUND_COLOR
  // fallback branch and never the real DOM-read primary path.
  Survey: () => (
    <div data-testid="survey" className="sd-root-modern">
      Survey UI
    </div>
  ),
}));

vi.mock("@/lib/endatix-api", () => {
  const hasSuccess = (result: unknown, success: boolean) =>
    result !== null &&
    typeof result === "object" &&
    "success" in result &&
    (result as { success: boolean }).success === success;
  const failure =
    (type: string, errorCode: string, fallback: string) =>
    (message?: string, details?: unknown) => ({
      success: false,
      error: { type, message: message || fallback, errorCode, details },
    });

  return {
    ApiResult: {
      isSuccess: (result: unknown) => hasSuccess(result, true),
      isError: (result: unknown) => hasSuccess(result, false),
      success: (data: unknown) => ({ success: true, data }),
      unknownError: failure("UnknownError", "unknown_error", "Unknown error"),
      networkError: failure("NetworkError", "NETWORK_ERROR", "Network error"),
      validationError: failure(
        "ValidationError",
        "VALIDATION_ERROR",
        "Validation error",
      ),
    },
    Submission: {},
  };
});

const defaultProps = {
  definition: JSON.stringify({
    pages: [
      {
        elements: [
          {
            type: "text",
            name: "question1",
            title: "Question 1",
          },
        ],
      },
    ],
  }),
  formId: "test-form-123",
  submission: undefined,
  requiresReCaptcha: false,
  isEmbed: false,
};

function renderSurveyComponent(
  propsOverride: Partial<typeof defaultProps> = {},
) {
  return render(
    <FormRuntimeProvider
      initialState={{
        formId: defaultProps.formId,
      }}
    >
      <SurveyComponent {...defaultProps} {...propsOverride} />
    </FormRuntimeProvider>,
  );
}

describe("SurveyComponent - open", () => {
  beforeEach(() => {
    mockUseRecordOpen.mockClear();
    mockUseSurveyModel.mockImplementation(() => ({
      surveyModel: new SurveyModel(defaultProps.definition),
      isLoading: false,
      error: null,
    }));
  });

  it("tells the runtime which response a partial save wrote to", () => {
    // Arrange
    renderSurveyComponent();
    const page = vi.mocked(useSubmissionQueue).mock.lastCall?.[2];

    // Act
    page?.onSaved({ submissionId: "77" } as never);

    // Assert
    const storage = mockUseStorageWithSurvey.mock.lastCall?.[0] as {
      getSubmissionId: () => string | undefined;
    };
    expect(storage.getSubmissionId()).toBe("77");
  });

  it("records a real respondent's open, though the wrapper passes a test view", () => {
    renderSurveyComponent({
      testSubmission: { renderCorner: () => null },
    } as never);

    expect(mockUseRecordOpen).toHaveBeenCalledWith(
      expect.objectContaining({
        formId: defaultProps.formId,
        isReady: true,
      }),
    );
  });

  it("gives the survey model the share link's token for its query-string save", () => {
    // Arrange & Act
    render(
      <FormRuntimeProvider
        initialState={{ formId: defaultProps.formId, token: "link-token" }}
      >
        <SurveyComponent {...defaultProps} />
      </FormRuntimeProvider>,
    );

    // Assert
    expect(mockUseSurveyModel).toHaveBeenCalledWith(
      expect.objectContaining({ urlToken: "link-token" }),
    );
  });

  it("gives the survey model a test link's write token", () => {
    // Arrange & Act
    renderSurveyComponent({
      testSubmission: { renderCorner: () => null, writeToken: "test-token" },
    } as never);

    // Assert
    expect(mockUseSurveyModel).toHaveBeenCalledWith(
      expect.objectContaining({ urlToken: "test-token" }),
    );
  });

  it("holds the open while the survey model failed to load", () => {
    mockUseSurveyModel.mockImplementation(() => ({
      surveyModel: null,
      isLoading: false,
      error: "Failed to load",
    }));

    renderSurveyComponent();

    expect(mockUseRecordOpen).toHaveBeenLastCalledWith(
      expect.objectContaining({ isReady: false }),
    );
  });
});

describe("SurveyComponent - submissionUpdateGuard Behavior", () => {
  let realSurveyModel: SurveyModel;

  beforeEach(() => {
    // Create a REAL SurveyModel instance using the actual SurveyJS library
    realSurveyModel = new SurveyModel(defaultProps.definition);
    realSurveyModel.data = { question1: "test" };
    realSurveyModel.currentPageNo = 0;
    realSurveyModel.showCompletePage = false;

    // Setup default mock return values
    mockSubmitPublicForm.mockResolvedValue({
      success: true,
      data: { submissionId: "sub-456" },
    });

    // Ensure useSurveyModel returns our real SurveyModel instance
    mockUseSurveyModel.mockImplementation(() => ({
      surveyModel: realSurveyModel,
      isLoading: false,
      error: null,
    }));
  });

  const fireCompleteEvent = () => {
    const mockEvent = {
      showSaveInProgress: vi.fn(),
      showSaveSuccess: vi.fn(),
      showSaveError: vi.fn(),
    } as unknown as CompleteEvent;
    realSurveyModel.onComplete.fire(realSurveyModel, mockEvent);
    return mockEvent;
  };

  const firePartialUpdate = () => {
    realSurveyModel.setValue("question1", "new value");
  };

  it("waits for in-flight partial before calling submitPublicForm", async () => {
    // Arrange
    let resolveWaitForPartial: () => void;
    const waitForPartialPromise = new Promise<void>((resolve) => {
      resolveWaitForPartial = resolve;
    });
    mockWaitForInFlightPartial.mockReturnValue(waitForPartialPromise);
    renderSurveyComponent();

    // Act
    await act(async () => {
      fireCompleteEvent();
    });

    // Assert
    expect(mockWaitForInFlightPartial).toHaveBeenCalledTimes(1);
    expect(mockSubmitPublicForm).not.toHaveBeenCalled();

    // Act
    await act(async () => {
      resolveWaitForPartial!();
      await waitForPartialPromise;
    });

    // Assert
    expect(mockSubmitPublicForm).toHaveBeenCalledTimes(1);
    expect(mockWaitForInFlightPartial.mock.invocationCallOrder[0]).toBeLessThan(
      mockSubmitPublicForm.mock.invocationCallOrder[0],
    );
  });

  it("should prevent partial updates while a form submission is in progress", async () => {
    // Arrange
    renderSurveyComponent();

    // Act
    let completeEventMocks!: ReturnType<typeof fireCompleteEvent>;
    await act(async () => {
      completeEventMocks = fireCompleteEvent();
    });

    // Assert
    expect(mockSubmitPublicForm).toHaveBeenCalledTimes(1);
    expect(mockClearQueue).toHaveBeenCalledTimes(1);
    expect(mockWaitForInFlightPartial).toHaveBeenCalledTimes(1);
    expect(completeEventMocks.showSaveInProgress).toHaveBeenCalled();

    // Act: Any subsequent partial update should be blocked
    await act(async () => {
      firePartialUpdate();
    });

    // Assert
    expect(mockEnqueueSubmission).not.toHaveBeenCalled();
    await expect(completeEventMocks.showSaveSuccess).toHaveBeenCalled();

    // Act: firing another partial update
    await act(async () => {
      firePartialUpdate();
    });

    // Assert
    expect(mockEnqueueSubmission).not.toHaveBeenCalled();
    await expect(completeEventMocks.showSaveSuccess).toHaveBeenCalled();
  });

  it("sends a structured embed completion payload after successful submission", async () => {
    // Arrange
    mockSubmitPublicForm.mockResolvedValue({
      success: true,
      data: {
        submissionId: "sub-456",
        isComplete: true,
        status: "completed",
        completedAt: "2026-05-26T10:00:00.000Z",
      },
    });
    renderSurveyComponent();

    // Act
    await act(async () => {
      fireCompleteEvent();
    });

    // Assert
    expect(mockSendEmbedMessage).toHaveBeenCalledWith("form-complete", {
      submissionId: "sub-456",
      success: true,
      isComplete: true,
      status: "completed",
      completedAt: "2026-05-26T10:00:00.000Z",
    });
  });

  it("should reset the guard flag on submission failure", async () => {
    // Arrange
    realSurveyModel.completedHtml =
      "<h3>Thank you for completing the survey</h3>";
    mockSubmitPublicForm.mockResolvedValue(
      ApiResult.networkError("Network error"),
    );
    renderSurveyComponent();

    // Act
    let completeEventMocks!: ReturnType<typeof fireCompleteEvent>;
    await act(async () => {
      completeEventMocks = fireCompleteEvent();
    });

    // Assert
    await expect(mockSubmitPublicForm).toHaveBeenCalledTimes(1);
    await expect(completeEventMocks.showSaveError).toHaveBeenCalledTimes(1);
    expect(completeEventMocks.showSaveError).toHaveBeenCalledWith(
      "Network error",
    );
    expect(realSurveyModel.showCompletePage).toBe(true);
    expect(realSurveyModel.completedHtml).toBe(FAILURE_TITLE);

    // Act: firing a partial update
    await act(async () => {
      firePartialUpdate();
    });

    // Assert
    await expect(mockEnqueueSubmission).toHaveBeenCalledTimes(1);
    const callArgs = mockEnqueueSubmission.mock.calls[0][0];
    expect(callArgs.isComplete).toBe(false);
    expect(JSON.parse(callArgs.jsonData).question1).toBe("new value");
  });

  it("restores thank-you HTML after a successful retry", async () => {
    const thankYouHtml = "<h3>Thank you for completing the survey</h3>";
    realSurveyModel.completedHtml = thankYouHtml;
    mockSubmitPublicForm
      .mockResolvedValueOnce(ApiResult.networkError("Network error"))
      .mockResolvedValueOnce({
        success: true,
        data: { submissionId: "sub-456" },
      });
    renderSurveyComponent();

    await act(async () => {
      fireCompleteEvent();
    });
    expect(realSurveyModel.completedHtml).toBe(FAILURE_TITLE);

    await act(async () => {
      fireCompleteEvent();
    });

    expect(realSurveyModel.completedHtml).toBe(thankYouHtml);
  });

  it("sends a structured embed error payload after failed submission", async () => {
    // Arrange
    mockSubmitPublicForm.mockResolvedValue(
      ApiResult.networkError("Network error"),
    );
    renderSurveyComponent();

    // Act
    await act(async () => {
      fireCompleteEvent();
    });

    // Assert
    expect(mockSendEmbedMessage).toHaveBeenCalledWith("form-error", {
      success: false,
      error: {
        type: "NetworkError",
        code: "NETWORK_ERROR",
        message: "Network error",
      },
    });
  });

  it("should prevent a second concurrent submission attempt", async () => {
    // Arrange
    renderSurveyComponent();

    // Act: firing first onComplete - Submission starts, guard is set
    await act(async () => {
      fireCompleteEvent();
    });
    await expect(mockSubmitPublicForm).toHaveBeenCalledTimes(1);

    // Act: firing a second onComplete immediately (while first is pending)
    let secondCompleteEventMocks!: ReturnType<typeof fireCompleteEvent>;
    await act(async () => {
      secondCompleteEventMocks = fireCompleteEvent();
    });

    // Assert: that the submission action was NOT called again
    await expect(mockSubmitPublicForm).toHaveBeenCalledTimes(1);
    await expect(
      secondCompleteEventMocks.showSaveInProgress,
    ).not.toHaveBeenCalled();
    await expect(mockSubmitPublicForm).toHaveBeenCalledTimes(1);
  });
});

describe("SurveyComponent - Embed Fill Mode", () => {
  let realSurveyModel: SurveyModel;
  // Controls what the getComputedStyle stub below returns for
  // .sd-root-modern's ::before — jsdom doesn't compute real pseudo-element
  // styles, so this simulates whether SurveyJS has (or hasn't yet) painted
  // its theme, independently per test.
  let pseudoBackgroundColor = "";
  let getComputedStyleSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    mockGetEmbedMessagingContext.mockReturnValue({});
    mockUseSurveyTheme.mockReturnValue({ theme: undefined, error: null });
    mockUseStorageWithSurvey.mockReturnValue({
      registerStorageHandlers: vi.fn(() => () => {}),
      isStorageReady: true,
    });
    document.documentElement.style.backgroundColor = "";
    document.body.style.backgroundColor = "";
    pseudoBackgroundColor = "";

    const realGetComputedStyle = window.getComputedStyle.bind(window);
    getComputedStyleSpy = vi
      .spyOn(window, "getComputedStyle")
      .mockImplementation((el: Element, pseudo?: string | null) => {
        if (pseudo === "::before" && el.classList?.contains("sd-root-modern")) {
          return {
            backgroundColor: pseudoBackgroundColor,
          } as CSSStyleDeclaration;
        }
        return realGetComputedStyle(el, pseudo);
      });

    realSurveyModel = new SurveyModel(defaultProps.definition);
    mockUseSurveyModel.mockImplementation(() => ({
      surveyModel: realSurveyModel,
      isLoading: false,
      error: null,
    }));
  });

  afterEach(() => {
    getComputedStyleSpy.mockRestore();
  });

  it("falls back to DEFAULT_FILL_BACKGROUND_COLOR when the survey hasn't painted its own background yet", async () => {
    // Arrange: pseudoBackgroundColor stays "" (unpainted) this test, so this
    // exercises the fallback, not the primary DOM-read path. themeVariables
    // is never consulted here (see survey-component.tsx) — SurveyJS v3
    // doesn't expose the surface color that way, so the only fallback left
    // is the same DEFAULT_FILL_BACKGROUND_COLOR the CSS fallback shows.
    mockGetEmbedMessagingContext.mockReturnValue({
      heightMode: "fill",
      embedId: "embed-1",
    });

    // Act
    let result!: ReturnType<typeof renderSurveyComponent>;
    await act(async () => {
      result = renderSurveyComponent({ isEmbed: true });
    });

    // Assert
    expect(document.body.style.backgroundColor).toBe(
      cssColor(DEFAULT_FILL_BACKGROUND_COLOR),
    );
    expect(document.documentElement.style.backgroundColor).toBe(
      cssColor(DEFAULT_FILL_BACKGROUND_COLOR),
    );
    const shell = result.container.querySelector('[class*="embedShell"]');
    expect(shell?.className).toEqual(expect.stringContaining("embedShellFill"));
  });

  it("uses the survey's own rendered background when already painted", async () => {
    // Arrange: this is the actual production path — SurveyJS v3 applies its
    // theme via an injected stylesheet targeting .sd-root-modern::before,
    // not via themeVariables applied as inline style (see the effect's
    // comment).
    mockGetEmbedMessagingContext.mockReturnValue({
      heightMode: "fill",
      embedId: "embed-1",
    });
    pseudoBackgroundColor = "rgb(11, 22, 33)";

    // Act
    await act(async () => {
      renderSurveyComponent({ isEmbed: true });
    });

    // Assert
    expect(document.body.style.backgroundColor).toBe(
      cssColor("rgb(11, 22, 33)"),
    );
  });

  it("re-paints when SurveyJS fires onAfterRenderSurvey, independent of React's own effect timing", async () => {
    // Arrange: this is the safety net for comment #1's concern — this
    // component's effect ordering relative to survey-react-ui's own
    // internal rendering isn't a contract either side promises, so the
    // paint must also react to SurveyJS's own "fully rendered" signal, not
    // only to our dependency array.
    mockGetEmbedMessagingContext.mockReturnValue({
      heightMode: "fill",
      embedId: "embed-1",
    });
    pseudoBackgroundColor = "rgb(40, 41, 42)";

    // Act
    await act(async () => {
      renderSurveyComponent({ isEmbed: true });
    });
    expect(document.body.style.backgroundColor).toBe(
      cssColor("rgb(40, 41, 42)"),
    );

    // Act: SurveyJS settles its theme/render later, independent of any
    // React re-render on our side, and announces it via this event.
    pseudoBackgroundColor = "rgb(50, 51, 52)";
    await act(async () => {
      realSurveyModel.onAfterRenderSurvey.fire(realSurveyModel, {
        survey: realSurveyModel,
        htmlElement: document.createElement("div"),
      });
    });

    // Assert
    expect(document.body.style.backgroundColor).toBe(
      cssColor("rgb(50, 51, 52)"),
    );
  });

  it("waits for isModelReady before painting (isStorageReady transitions false -> true)", async () => {
    // Arrange: surveyModel already exists, but storage isn't ready yet —
    // isModelReady is false, so "Loading..." renders instead of the real
    // shell, and .sd-root-modern doesn't exist in the DOM yet.
    mockGetEmbedMessagingContext.mockReturnValue({
      heightMode: "fill",
      embedId: "embed-1",
    });
    mockUseStorageWithSurvey.mockReturnValue({
      registerStorageHandlers: vi.fn(() => () => {}),
      isStorageReady: false,
    });

    // Act
    const result = renderSurveyComponent({ isEmbed: true });
    await act(async () => {});

    // Assert: no crash querying a DOM that isn't there yet, and no paint.
    expect(document.body.style.backgroundColor).toBe("");

    // Act: storage becomes ready.
    mockUseStorageWithSurvey.mockReturnValue({
      registerStorageHandlers: vi.fn(() => () => {}),
      isStorageReady: true,
    });
    await act(async () => {
      result.rerender(
        <FormRuntimeProvider initialState={{ formId: defaultProps.formId }}>
          <SurveyComponent {...defaultProps} isEmbed />
        </FormRuntimeProvider>,
      );
    });

    // Assert
    expect(document.body.style.backgroundColor).toBe(
      cssColor(DEFAULT_FILL_BACKGROUND_COLOR),
    );
  });

  it("restores the prior background on unmount", async () => {
    // Arrange: something (e.g. an earlier fill-mode instance, or an inline
    // style already on the page) had set a background before this mounts.
    document.documentElement.style.backgroundColor = "rgb(10, 20, 30)";
    document.body.style.backgroundColor = "rgb(10, 20, 30)";
    mockGetEmbedMessagingContext.mockReturnValue({
      heightMode: "fill",
      embedId: "embed-1",
    });

    // Act
    let result!: ReturnType<typeof renderSurveyComponent>;
    await act(async () => {
      result = renderSurveyComponent({ isEmbed: true });
    });
    expect(document.body.style.backgroundColor).toBe(
      cssColor(DEFAULT_FILL_BACKGROUND_COLOR),
    );

    await act(async () => {
      result.unmount();
    });

    // Assert
    expect(document.body.style.backgroundColor).toBe("rgb(10, 20, 30)");
    expect(document.documentElement.style.backgroundColor).toBe(
      "rgb(10, 20, 30)",
    );
  });

  it("restores the prior background on a fill-to-auto transition", async () => {
    // Arrange
    document.documentElement.style.backgroundColor = "rgb(10, 20, 30)";
    document.body.style.backgroundColor = "rgb(10, 20, 30)";
    mockGetEmbedMessagingContext.mockReturnValue({
      heightMode: "fill",
      embedId: "embed-1",
    });

    // Act: mount in fill mode.
    const result = renderSurveyComponent({ isEmbed: true });
    await act(async () => {});
    expect(document.body.style.backgroundColor).toBe(
      cssColor(DEFAULT_FILL_BACKGROUND_COLOR),
    );

    // Act: same instance, but the embed context no longer reports fill mode.
    mockGetEmbedMessagingContext.mockReturnValue({});
    await act(async () => {
      result.rerender(
        <FormRuntimeProvider initialState={{ formId: defaultProps.formId }}>
          <SurveyComponent {...defaultProps} isEmbed />
        </FormRuntimeProvider>,
      );
    });

    // Assert: back to whatever was there before fill mode ever ran.
    expect(document.body.style.backgroundColor).toBe("rgb(10, 20, 30)");
    expect(document.documentElement.style.backgroundColor).toBe(
      "rgb(10, 20, 30)",
    );
  });

  it("does not paint html/body in the default auto-resize embed mode", async () => {
    // Arrange
    mockGetEmbedMessagingContext.mockReturnValue({});

    // Act
    let result!: ReturnType<typeof renderSurveyComponent>;
    await act(async () => {
      result = renderSurveyComponent({ isEmbed: true });
    });

    // Assert
    expect(document.body.style.backgroundColor).toBe("");
    expect(document.documentElement.style.backgroundColor).toBe("");
    const shell = result.container.querySelector('[class*="embedShell"]');
    expect(shell?.className).not.toEqual(
      expect.stringContaining("embedShellFill"),
    );
  });

  it("ignores heightMode=fill when not embedded at all", async () => {
    // Arrange
    mockGetEmbedMessagingContext.mockReturnValue({ heightMode: "fill" });

    // Act
    await act(async () => {
      renderSurveyComponent({ isEmbed: false });
    });

    // Assert
    expect(document.body.style.backgroundColor).toBe("");
    expect(document.documentElement.style.backgroundColor).toBe("");
  });

  it("ignores heightMode=fill without an embedId (not a genuine SDK load)", async () => {
    // Arrange: only embed.js ever sets heightMode=fill, and it always sets
    // embedId alongside it — a bare ?heightMode=fill (e.g. someone opening
    // the embed URL directly) shouldn't trigger fill styling.
    mockGetEmbedMessagingContext.mockReturnValue({ heightMode: "fill" });

    // Act
    let result!: ReturnType<typeof renderSurveyComponent>;
    await act(async () => {
      result = renderSurveyComponent({ isEmbed: true });
    });

    // Assert
    expect(document.body.style.backgroundColor).toBe("");
    expect(document.documentElement.style.backgroundColor).toBe("");
    const shell = result.container.querySelector('[class*="embedShell"]');
    expect(shell?.className).not.toEqual(
      expect.stringContaining("embedShellFill"),
    );
  });

  it("re-applies the background once the survey's real theme finishes applying", async () => {
    // Arrange: useSurveyTheme applies Endatix first and the stored theme a
    // render later once it's parsed (see use-survey-theme.hook.tsx), which
    // repaints .sd-root-modern::before with the real color — the effect
    // must re-run on that second pass (via the appliedTheme dep), not just
    // the first, so the newly-painted color actually gets picked up.
    mockGetEmbedMessagingContext.mockReturnValue({
      heightMode: "fill",
      embedId: "embed-1",
    });
    mockUseSurveyTheme.mockReturnValue({ theme: undefined, error: null });
    pseudoBackgroundColor = "rgb(1, 1, 1)";

    // Act: first pass, as if only the fallback theme has been applied so far.
    const result = renderSurveyComponent({ isEmbed: true });
    await act(async () => {});

    // Assert
    expect(document.body.style.backgroundColor).toBe(cssColor("rgb(1, 1, 1)"));

    // Act: second pass, simulating the real theme finishing application and
    // repainting .sd-root-modern::before with its own color.
    pseudoBackgroundColor = "rgb(2, 2, 2)";
    mockUseSurveyTheme.mockReturnValue({
      theme: { themeName: "custom" },
      error: null,
    });
    await act(async () => {
      result.rerender(
        <FormRuntimeProvider initialState={{ formId: defaultProps.formId }}>
          <SurveyComponent {...defaultProps} isEmbed />
        </FormRuntimeProvider>,
      );
    });

    // Assert
    expect(document.body.style.backgroundColor).toBe(cssColor("rgb(2, 2, 2)"));
  });

  it("does not flash back to the pre-fill-mode color when appliedTheme changes mid-session", async () => {
    // Regression test for review feedback: restoring the pre-fill-mode
    // color used to be tied to the same effect (and dependency array) that
    // repaints on appliedTheme changes, so a theme arriving after mount
    // would run that cleanup — restoring to the pre-fill-mode color — right
    // before repainting, a transient flash on every theme update. Restore
    // is now its own effect keyed only on isFillMode, so it must not run
    // just because appliedTheme changed.
    document.documentElement.style.backgroundColor = "rgb(10, 20, 30)";
    document.body.style.backgroundColor = "rgb(10, 20, 30)";
    mockGetEmbedMessagingContext.mockReturnValue({
      heightMode: "fill",
      embedId: "embed-1",
    });
    mockUseSurveyTheme.mockReturnValue({ theme: undefined, error: null });
    pseudoBackgroundColor = "rgb(1, 1, 1)";

    const result = renderSurveyComponent({ isEmbed: true });
    await act(async () => {});
    expect(document.body.style.backgroundColor).toBe(cssColor("rgb(1, 1, 1)"));

    const bodyBackgroundHistory: string[] = [];
    const observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        if (mutation.attributeName === "style") {
          bodyBackgroundHistory.push(document.body.style.backgroundColor);
        }
      }
    });
    observer.observe(document.body, {
      attributes: true,
      attributeFilter: ["style"],
    });

    pseudoBackgroundColor = "rgb(2, 2, 2)";
    mockUseSurveyTheme.mockReturnValue({
      theme: { themeName: "custom" },
      error: null,
    });
    await act(async () => {
      result.rerender(
        <FormRuntimeProvider initialState={{ formId: defaultProps.formId }}>
          <SurveyComponent {...defaultProps} isEmbed />
        </FormRuntimeProvider>,
      );
    });
    observer.disconnect();

    // Assert: the only observed body background write is the new real
    // color — never reset to the pre-fill-mode value in between.
    expect(bodyBackgroundHistory).toEqual([cssColor("rgb(2, 2, 2)")]);
  });
});

describe("SurveyComponent - reCAPTCHA on submit", () => {
  const thankYouHtml = "<h3>Thank you for completing the survey</h3>";
  let realSurveyModel: SurveyModel;

  beforeEach(() => {
    realSurveyModel = new SurveyModel(defaultProps.definition);
    realSurveyModel.data = { question1: "test" };
    realSurveyModel.completedHtml = thankYouHtml;
    vi.mocked(recaptchaConfig.isReCaptchaEnabled).mockReturnValue(true);
    vi.mocked(getReCaptchaToken).mockResolvedValue("fresh-token");
    mockWaitForInFlightPartial.mockResolvedValue(undefined);
    mockSubmitPublicForm.mockResolvedValue({
      success: true,
      data: { submissionId: "sub-456" },
    });
    mockUseSurveyModel.mockImplementation(() => ({
      surveyModel: realSurveyModel,
      isLoading: false,
      error: null,
    }));
  });

  const complete = async () => {
    const event = {
      showSaveInProgress: vi.fn(),
      showSaveSuccess: vi.fn(),
      showSaveError: vi.fn(),
    };
    await act(async () => {
      realSurveyModel.onComplete.fire(
        realSurveyModel,
        event as unknown as CompleteEvent,
      );
    });
    return event;
  };

  const expectFailureState = (event: Awaited<ReturnType<typeof complete>>) => {
    expect(realSurveyModel.completedHtml).toBe(FAILURE_TITLE);
    expect(event.showSaveError).toHaveBeenCalledWith(expect.any(String));
    expect(event.showSaveError.mock.calls[0][0]).not.toBe("");
    expect(event.showSaveSuccess).not.toHaveBeenCalled();
    expect(mockSendEmbedMessage).toHaveBeenCalledWith(
      "form-error",
      expect.objectContaining({ success: false }),
    );
    expect(mockSendEmbedMessage).not.toHaveBeenCalledWith(
      "form-complete",
      expect.anything(),
    );
  };

  it("sends the token with the completion", async () => {
    renderSurveyComponent({ requiresReCaptcha: true });

    await complete();

    expect(getReCaptchaToken).toHaveBeenCalledWith("submit_form");
    expect(mockSubmitPublicForm).toHaveBeenCalledWith(
      defaultProps.formId,
      expect.objectContaining({ reCaptchaToken: "fresh-token" }),
      undefined,
      undefined,
    );
  });

  it("shows the save failure when the token request rejects, and saves nothing", async () => {
    vi.mocked(getReCaptchaToken).mockRejectedValue(
      new Error("Invalid site key or not loaded in api.js"),
    );
    renderSurveyComponent({ requiresReCaptcha: true });

    const event = await complete();

    expectFailureState(event);
    expect(event.showSaveError).toHaveBeenCalledWith(
      "We couldn't run the security check. Disable content blockers and try again.",
    );
    expect(mockSubmitPublicForm).not.toHaveBeenCalled();
  });

  it("shows the save failure when the submit itself throws", async () => {
    mockSubmitPublicForm.mockRejectedValue(new Error("boom"));
    renderSurveyComponent({ requiresReCaptcha: true });

    const event = await complete();

    expectFailureState(event);
  });

  it("says the answers wait, not that an error occurred, when the form closed meanwhile", async () => {
    // Arrange
    mockSubmitPublicForm.mockResolvedValue({
      success: false,
      error: {
        type: "ForbiddenError",
        message: "This survey is closed.",
        errorCode: "form_unavailable",
      },
    });
    renderSurveyComponent();

    // Act
    const event = await complete();

    // Assert
    expect(realSurveyModel.completedHtml).toBe(
      "<h3>Your answers are not submitted yet</h3>",
    );
    expect(event.showSaveError).toHaveBeenCalledWith(
      "This survey is closed. Your answers are still on this page. Try again when the survey is open.",
    );
  });

  it("shows the API's reCAPTCHA refusal as the save failure", async () => {
    mockSubmitPublicForm.mockResolvedValue({
      success: false,
      error: {
        type: "ValidationError",
        message: "reCAPTCHA verification failed",
        errorCode: "recaptcha_verification_failed",
      },
    });
    renderSurveyComponent({ requiresReCaptcha: true });

    const event = await complete();

    expectFailureState(event);
    expect(event.showSaveError).toHaveBeenCalledWith(
      "reCAPTCHA verification failed",
    );
    expect(mockSendEmbedMessage).toHaveBeenCalledWith("form-error", {
      success: false,
      error: {
        type: "ValidationError",
        code: "recaptcha_verification_failed",
        message: "reCAPTCHA verification failed",
      },
    });
  });

  it("keeps the answers and, on retry, fetches a new token and saves", async () => {
    vi.mocked(getReCaptchaToken)
      .mockRejectedValueOnce(new Error("network down"))
      .mockResolvedValueOnce("second-token");
    renderSurveyComponent({ requiresReCaptcha: true });

    const failed = await complete();
    expectFailureState(failed);
    expect(realSurveyModel.data).toEqual({ question1: "test" });

    const retried = await complete();

    expect(getReCaptchaToken).toHaveBeenCalledTimes(2);
    expect(mockSubmitPublicForm).toHaveBeenCalledTimes(1);
    expect(mockSubmitPublicForm).toHaveBeenCalledWith(
      defaultProps.formId,
      expect.objectContaining({
        reCaptchaToken: "second-token",
        jsonData: expect.stringContaining('"question1": "test"'),
      }),
      undefined,
      undefined,
    );
    expect(retried.showSaveSuccess).toHaveBeenCalled();
    expect(realSurveyModel.completedHtml).toBe(thankYouHtml);
  });

  it("does not say thank you while the token is still pending", async () => {
    vi.mocked(getReCaptchaToken).mockReturnValue(new Promise(() => {}));
    renderSurveyComponent({ requiresReCaptcha: true });

    const event = await complete();

    expect(realSurveyModel.completedHtml).toBe(PENDING_TITLE);
    expect(event.showSaveInProgress).toHaveBeenCalled();
  });

  it("keeps conditional thank-you copy off the page until the save succeeds", async () => {
    realSurveyModel.completedHtmlOnCondition = [
      new HtmlConditionItem("true", "<h3>Conditional thanks</h3>"),
    ];
    vi.mocked(getReCaptchaToken)
      .mockRejectedValueOnce(new Error("network down"))
      .mockResolvedValueOnce("second-token");
    renderSurveyComponent({ requiresReCaptcha: true });

    await complete();
    expect(realSurveyModel.renderedCompletedHtml).toBe(FAILURE_TITLE);

    await complete();
    expect(realSurveyModel.renderedCompletedHtml).toBe(
      "<h3>Conditional thanks</h3>",
    );
  });

  it("keeps every locale's thank-you copy off the page until the save succeeds", async () => {
    realSurveyModel.locCompletedHtml.setJson({
      default: "<h3>Thanks</h3>",
      de: "<h3>Danke</h3>",
    });
    vi.mocked(getReCaptchaToken)
      .mockRejectedValueOnce(new Error("network down"))
      .mockResolvedValueOnce("second-token");
    renderSurveyComponent({ requiresReCaptcha: true });

    await complete();
    realSurveyModel.locale = "de";
    expect(realSurveyModel.renderedCompletedHtml).toBe(
      "<h3>Es ist ein Fehler aufgetreten. Die Ergebnisse konnten nicht gespeichert werden.</h3>",
    );

    await complete();
    expect(realSurveyModel.renderedCompletedHtml).toBe("<h3>Danke</h3>");
    realSurveyModel.locale = "";
    expect(realSurveyModel.renderedCompletedHtml).toBe("<h3>Thanks</h3>");
  });

  it("asks for no token when the form does not require reCAPTCHA", async () => {
    renderSurveyComponent({ requiresReCaptcha: false });

    await complete();

    expect(getReCaptchaToken).not.toHaveBeenCalled();
    expect(mockSubmitPublicForm).toHaveBeenCalledTimes(1);
  });
});
