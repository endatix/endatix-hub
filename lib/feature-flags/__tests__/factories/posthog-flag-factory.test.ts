import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  onTestFinished,
  vi,
} from "vitest";

vi.mock("next/server", () => ({
  connection: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/features/auth", () => ({
  getSession: vi.fn().mockResolvedValue({
    username: "test-user",
    accessToken: "test-token",
    refreshToken: "test-refresh-token",
    isLoggedIn: true,
  }),
}));

const createPostHogAdapter = vi.hoisted(() => vi.fn());
const hoisted = vi.hoisted(() => ({
  realCreatePostHogAdapter: undefined as never,
}));

vi.mock("@flags-sdk/posthog", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@flags-sdk/posthog")>();
  hoisted.realCreatePostHogAdapter = actual.createPostHogAdapter as never;
  createPostHogAdapter.mockImplementation(actual.createPostHogAdapter);
  return { ...actual, createPostHogAdapter };
});

const flagCalls: Array<{ adapter: unknown; key: string }> = [];

vi.mock("flags/next", () => ({
  dedupe: (fn: unknown) => fn,
  flag: (options: { adapter: unknown; key: string }) => {
    flagCalls.push({ adapter: options.adapter, key: options.key });
    return async () => ({ source: "posthog" });
  },
}));

import { once } from "node:events";
import { createServer, type Socket } from "node:net";
import { TelemetryLogger } from "@/features/telemetry";
import { PostHogFlagFactory } from "@/lib/feature-flags/factories/posthog-flag-factory";

describe("PostHogFlagFactory", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    flagCalls.length = 0;
    createPostHogAdapter.mockClear();
    process.env = { ...originalEnv };
    process.env.POSTHOG_PROJECT_TOKEN = "phc_from_project_token";
    process.env.POSTHOG_HOST = "https://eu.i.posthog.com";
    delete process.env.POSTHOG_SECRET_KEY;
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it("passes POSTHOG_PROJECT_TOKEN into createPostHogAdapter", () => {
    new PostHogFlagFactory();

    expect(createPostHogAdapter).toHaveBeenCalledWith(
      expect.objectContaining({
        postHogKey: "phc_from_project_token",
        postHogOptions: expect.objectContaining({
          host: "https://eu.i.posthog.com",
        }),
      }),
    );
  });

  it("does not pass a reverse-proxy path as the Node host", () => {
    process.env.POSTHOG_HOST = "/ingest";

    new PostHogFlagFactory();

    expect(createPostHogAdapter).toHaveBeenCalledWith(
      expect.objectContaining({
        postHogOptions: expect.objectContaining({
          host: "https://us.i.posthog.com",
        }),
      }),
    );
  });

  it("bounds flag requests: a short timeout and no retries", () => {
    // Act
    new PostHogFlagFactory();

    // Assert
    expect(createPostHogAdapter).toHaveBeenCalledWith(
      expect.objectContaining({
        postHogOptions: expect.objectContaining({
          featureFlagsRequestTimeoutMs: 400,
          featureFlagsRequestMaxRetries: 0,
        }),
      }),
    );
  });

  it("evaluates remotely when no secret key is set", () => {
    // Act
    new PostHogFlagFactory();

    // Assert
    const { postHogOptions } = createPostHogAdapter.mock.calls[0]?.[0];
    expect(postHogOptions).toMatchObject({ enableLocalEvaluation: false });
    expect(postHogOptions).not.toHaveProperty("secretKey");
  });

  it("evaluates locally with POSTHOG_SECRET_KEY", () => {
    // Arrange
    vi.stubEnv("POSTHOG_SECRET_KEY", " phs_from_secret_key ");

    // Act
    new PostHogFlagFactory();

    // Assert
    expect(createPostHogAdapter).toHaveBeenCalledWith(
      expect.objectContaining({
        postHogOptions: expect.objectContaining({
          secretKey: "phs_from_secret_key",
          enableLocalEvaluation: true,
        }),
      }),
    );
  });

  it("wires flags/next to a deciding adapter, never the v0 builders", () => {
    // Arrange
    const factory = new PostHogFlagFactory();

    // Act
    factory.createFlag({ key: "ai-features", defaultValue: false });
    factory.createFlag({
      key: "object-flag",
      defaultValue: { enabled: false },
    });

    // Assert
    expect(flagCalls).toHaveLength(2);
    for (const { adapter } of flagCalls) {
      expect(adapter).toHaveProperty("decide");
      expect(adapter).not.toHaveProperty("isFeatureEnabled");
      // Bulk evaluation would bypass the per-flag deadline.
      expect(adapter).not.toHaveProperty("bulkDecide");
    }
  });

  describe("parsePayload", () => {
    // mockClear() in the outer beforeEach keeps implementations, so restore the real one.
    afterEach(() => {
      createPostHogAdapter.mockImplementation(hoisted.realCreatePostHogAdapter);
    });

    const definition = {
      key: "parsed-flag",
      defaultValue: { enabled: false },
      parsePayload: (payload: unknown) => ({
        enabled: (payload as { source?: string }).source === "posthog",
      }),
    };

    /** Drives the adapter handed to `flags/next`, which is where parsing now happens. */
    function decideWith(payload: unknown) {
      createPostHogAdapter.mockReturnValue(
        Object.assign(() => ({ decide: vi.fn() }), {
          payload: () => ({
            decide: async ({ defaultValue }: { defaultValue?: unknown }) =>
              payload === MISSING ? defaultValue : payload,
          }),
        }),
      );

      new PostHogFlagFactory().createFlag(definition);
      const adapter = flagCalls.at(-1)?.adapter as {
        decide: (params: Record<string, unknown>) => Promise<unknown>;
      };
      return adapter.decide({ key: definition.key });
    }

    const MISSING = Symbol("missing");

    it("parses a real PostHog payload", async () => {
      expect(await decideWith({ source: "posthog" })).toEqual({
        enabled: true,
      });
    });

    // The parser expects raw PostHog JSON. Handing it Hub's own typed default would
    // transform it — or throw — instead of returning the default unchanged.
    it("returns defaultValue untouched when PostHog has no payload", async () => {
      expect(await decideWith(MISSING)).toBe(definition.defaultValue);
    });
  });

  // The 2026-12-07 incident: PostHog accepted connections and never answered, and every
  // server render waited about 9 s for `/flags` before falling back.
  describe("when PostHog accepts connections and never answers", () => {
    let warn: ReturnType<typeof vi.spyOn>;

    beforeEach(async () => {
      warn = vi.spyOn(TelemetryLogger, "warn").mockImplementation(() => {});
      process.env.POSTHOG_HOST = await hangingHost();
    });

    /** Decides the way `flags/next` does, through the adapter the factory handed it. */
    async function decide<T>(definition: {
      key: string;
      defaultValue: T;
      parsePayload?: (payload: unknown) => T;
    }) {
      new PostHogFlagFactory().createFlag(definition);
      type Adapter = {
        decide: (params: Record<string, unknown>) => Promise<T>;
      };
      const given = flagCalls.at(-1)?.adapter as Adapter | (() => Adapter);
      const adapter = typeof given === "function" ? given() : given;
      const started = performance.now();
      const value = await adapter.decide({
        key: definition.key,
        entities: { distinctId: "anonymous" },
        defaultValue: definition.defaultValue,
      });
      return { value, elapsedMs: performance.now() - started };
    }

    it("returns the default within the render budget", async () => {
      // Act
      const { value, elapsedMs } = await decide({
        key: "white-labeling",
        defaultValue: false,
      });

      // Assert
      expect(value).toBe(false);
      expect(elapsedMs).toBeLessThan(1000);
    });

    // posthog-node waits for the first flag definitions before it evaluates, and that
    // request has no working timeout: without the Hub's own deadline it never settles.
    it("returns the default on a cold start with a secret key", async () => {
      // Arrange
      vi.stubEnv("POSTHOG_SECRET_KEY", "phs_dummy_not_a_real_key");

      // Act
      const { value, elapsedMs } = await decide({
        key: "white-labeling",
        defaultValue: false,
      });

      // Assert
      expect(value).toBe(false);
      expect(elapsedMs).toBeLessThan(1000);
    });

    it("returns a payload flag's default untouched", async () => {
      // Arrange
      const defaultValue = { enabled: false };
      const parsePayload = vi.fn(() => ({ enabled: true }));

      // Act
      const { value } = await decide({
        key: "object-flag",
        defaultValue,
        parsePayload,
      });

      // Assert
      expect(value).toBe(defaultValue);
      expect(parsePayload).not.toHaveBeenCalled();
    });

    it("logs one warning through TelemetryLogger", async () => {
      // Act
      await decide({ key: "white-labeling", defaultValue: false });

      // Assert
      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining("fell back to defaults"),
        expect.objectContaining({ reason: "timeout" }),
        "endatix-hub.feature-flags",
      );
    });
  });
});

/** A local origin that accepts TCP connections and never answers. */
async function hangingHost(): Promise<string> {
  const sockets = new Set<Socket>();
  const server = createServer((socket) => {
    sockets.add(socket);
    socket.on("error", () => {});
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  onTestFinished(() => {
    for (const socket of sockets) socket.destroy();
    server.close();
  });
  const address = server.address();
  if (!address || typeof address === "string")
    throw new Error("Expected a TCP listener");
  return `http://127.0.0.1:${address.port}`;
}
