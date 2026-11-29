import { describe, it, expect, beforeEach, vi, afterEach } from "vitest";
import posthog from "posthog-js";
import {
  initPostHog,
  isPostHogInitialized,
  ensureReady,
} from "../client/client";
import type { PostHogConfig, PostHogClientOptions } from "../shared/types";

// Mock posthog-js
vi.mock("posthog-js", () => ({
  default: {
    init: vi.fn(),
    get_property: vi.fn(),
    register: vi.fn(),
    getSessionProperty: vi.fn(),
    register_for_session: vi.fn(),
    __loaded: false,
  },
}));

describe("PostHog Client", () => {
  const mockConfig: PostHogConfig = {
    apiKey: "test-api-key",
    apiHost: "https://test.posthog.com",
    uiHost: "https://app.posthog.com",
    enabled: true,
    debug: false,
  };

  const mockOptions: Partial<PostHogClientOptions> = {
    capturePageview: false,
    disableSessionRecording: true,
  };

  beforeEach(() => {
    vi.resetModules();
    vi.mocked(posthog).__loaded = false;
    vi.stubGlobal("window", {});
  });

  afterEach(() => {
    vi.resetAllMocks();
  });

  describe("isPostHogInitialized", () => {
    it("should return true when PostHog is initialized", () => {
      // Arrange
      vi.mocked(posthog).__loaded = true;

      // Act
      const result = isPostHogInitialized();

      // Assert
      expect(result).toBe(true);
    });

    it("should return false when PostHog is not initialized", () => {
      // Arrange
      vi.mocked(posthog).__loaded = false;

      // Act
      const result = isPostHogInitialized();

      // Assert
      expect(result).toBe(false);
    });
  });

  describe("initPostHog", () => {
    it("should handle initialization errors gracefully", () => {
      // Arrange
      const consoleErrorSpy = vi
        .spyOn(console, "error")
        .mockImplementation(() => {});

      vi.mocked(posthog.init).mockImplementationOnce(() => {
        throw new Error("Initialization error");
      });

      // Act
      const result = initPostHog(mockConfig, { ...mockOptions });

      // Assert
      expect(result).toBe(false);
      expect(posthog.init).toHaveBeenCalled();
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        "[PostHog] Failed to initialize:",
        expect.any(Error),
      );

      consoleErrorSpy.mockRestore();
    });

    it("should initialize PostHog with the correct config", () => {
      // Act
      const result = initPostHog(mockConfig, mockOptions);

      // Assert
      expect(result).toBe(true);
      expect(posthog.init).toHaveBeenCalledWith(
        mockConfig.apiKey,
        expect.objectContaining({
          api_host: mockConfig.apiHost,
          ui_host: mockConfig.uiHost,
          capture_pageview: mockOptions.capturePageview,
          disable_session_recording: mockOptions.disableSessionRecording,
        }),
      );
    });

    it("redacts personalized link tokens before any event is sent", () => {
      initPostHog(mockConfig, mockOptions);

      const { before_send: beforeSend } = vi.mocked(posthog.init).mock
        .calls[0][1] as { before_send: (event: unknown) => unknown };
      const sent = beforeSend({
        event: "$pageview",
        properties: {
          $current_url: "https://hub.example.com/share/42/a/secret",
        },
      });

      expect(JSON.stringify(sent)).not.toContain("secret");
    });

    it("redacts review locations in sign-in events and stored attribution without changing the return URL", () => {
      const handle = "3aa8db09-8e1c-45d9-9b99-bc0938adc3cc";
      const path = `/hub/forms/9007199254740993/draft-reviews/${handle}`;
      const search = new URLSearchParams({ returnUrl: path }).toString();
      const url = `https://fixture.test/hub/signin?${search}`;
      const entry = { r: path, u: url };
      vi.mocked(posthog.get_property).mockImplementation(key => key === "$initial_person_info" ? entry : undefined);
      initPostHog(mockConfig, mockOptions);
      const { before_send: send } = vi.mocked(posthog.init).mock.calls[0][1] as {
        before_send: (event: unknown) => unknown;
      };
      const result = send({ event: "$pageview", properties: {
        url, path: "/hub/signin", search, referrer: path, $current_url: url,
        $referrer: path, $snapshot_data: [{ href: encodeURIComponent(url) }],
      }, $set_once: { $initial_current_url: url } });
      expect(JSON.stringify(result)).not.toMatch(/draft-reviews|3aa8db09|9007199254740993/);
      expect(posthog.register).toHaveBeenCalledWith({ $initial_person_info: { u: "[redacted]", r: "[redacted]" } });
      expect(new URL(url).searchParams.get("returnUrl")).toBe(path);
    });

    it("cleans the stored first-page URL that feature flag calls send", () => {
      initPostHog(mockConfig, mockOptions);
      vi.mocked(posthog.get_property).mockImplementation((key: string) =>
        key === "$initial_person_info"
          ? { u: "https://hub.example.com/share/42/a/secret" }
          : undefined,
      );

      const { before_send: beforeSend } = vi.mocked(posthog.init).mock
        .calls[0][1] as { before_send: (event: unknown) => unknown };
      beforeSend({ event: "$pageview", properties: {} });

      expect(posthog.register).toHaveBeenCalledWith({
        $initial_person_info: {
          u: "https://hub.example.com/share/42/a/[redacted]",
        },
      });
    });

    it("cleans persisted and session-scoped review attribution on load before flags", () => {
      const path = "/forms/42/draft-reviews/3aa8db09-8e1c-45d9-9b99-bc0938adc3cc";
      const url = `https://fixture.test/signin?returnUrl=${encodeURIComponent(path)}`;
      vi.mocked(posthog.get_property).mockImplementation(key => key === "$client_session_props" ? { props: { u: url } } : undefined);
      vi.mocked(posthog.getSessionProperty).mockImplementation(key => key === "$referrer" ? url : undefined);
      initPostHog(mockConfig);
      const { loaded } = vi.mocked(posthog.init).mock.calls[0][1]!;
      loaded!(posthog);
      expect(posthog.register).toHaveBeenCalledWith({ $client_session_props: { props: { u: "[redacted]" } } });
      expect(posthog.register_for_session).toHaveBeenCalledWith({ $referrer: "[redacted]" });
    });

    it("does not start capture or recording on a review sign-in", () => {
      vi.stubGlobal("window", { location: { href: "https://fixture.test/signin?returnUrl=%2Fforms%2F42%2Fdraft-reviews%2Fhandle" } });
      expect(initPostHog(mockConfig)).toBe(false);
      expect(posthog.init).not.toHaveBeenCalled();
    });

    it("should not initialize when PostHog is disabled", () => {
      // Arrange
      const disabledConfig = { ...mockConfig, enabled: false };

      // Act
      const result = initPostHog(disabledConfig, mockOptions);

      // Assert
      expect(result).toBe(false);
      expect(posthog.init).not.toHaveBeenCalled();
    });

    it("should not initialize when in a non-browser environment", () => {
      // Arrange
      vi.stubGlobal("window", undefined);

      // Act
      const result = initPostHog(mockConfig, mockOptions);

      // Assert
      expect(result).toBe(false);
      expect(posthog.init).not.toHaveBeenCalled();
    });

    it("should not reinitialize when already initialized", () => {
      // Arrange
      vi.mocked(posthog).__loaded = true;

      // Act
      const result = initPostHog(mockConfig, mockOptions);

      // Assert
      expect(result).toBe(false);
      expect(posthog.init).not.toHaveBeenCalled();
    });
  });

  describe("ensureReady", () => {
    let consoleWarnSpy: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
      consoleWarnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    });

    afterEach(() => {
      consoleWarnSpy.mockRestore();
    });

    it("should return true when PostHog is already initialized", () => {
      // Arrange
      vi.mocked(posthog).__loaded = true;

      // Act
      const result = ensureReady(mockConfig);

      // Assert
      expect(result).toBe(true);
      expect(posthog.init).not.toHaveBeenCalled();
    });

    it("should initialize PostHog when not initialized", () => {
      // Arrange
      vi.mocked(posthog).__loaded = false;
      vi.mocked(posthog.init).mockImplementationOnce(() => {
        vi.mocked(posthog).__loaded = true;
        return posthog;
      });

      // Act
      const result = ensureReady(mockConfig);

      // Assert
      expect(result).toBe(true);
      expect(posthog.init).toHaveBeenCalled();
    });

    it("should return false when no config is provided", () => {
      // Act
      const result = ensureReady(undefined);

      // Assert
      expect(result).toBe(false);
      expect(posthog.init).not.toHaveBeenCalled();
      expect(consoleWarnSpy).toHaveBeenCalledWith(
        "[PostHog] Can't perform operation: No configuration provided",
      );
    });

    it("should return false in non-browser environment", () => {
      // Arrange
      vi.stubGlobal("window", undefined);

      // Act
      const result = ensureReady(mockConfig);

      // Assert
      expect(result).toBe(false);
      expect(posthog.init).not.toHaveBeenCalled();
    });

    it("should include operation context in warning message", () => {
      // Act
      ensureReady(undefined, undefined, {
        operation: "check feature",
        identifier: "test-feature",
      });

      // Assert
      expect(consoleWarnSpy).toHaveBeenCalledWith(
        '[PostHog] Can\'t check feature "test-feature": No configuration provided',
      );
    });
  });
});
