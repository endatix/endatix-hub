import { once } from "node:events";
import { createServer, type Socket } from "node:net";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";

vi.mock("next/server", () => ({
  connection: vi.fn().mockResolvedValue(undefined),
}));

type CreatePostHogAdapter =
  typeof import("@flags-sdk/posthog").createPostHogAdapter;
const createPostHogAdapter = vi.hoisted(() => vi.fn());
const real = vi.hoisted(() => ({
  createPostHogAdapter: undefined as unknown as CreatePostHogAdapter,
}));

vi.mock("@flags-sdk/posthog", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@flags-sdk/posthog")>();
  real.createPostHogAdapter = actual.createPostHogAdapter;
  createPostHogAdapter.mockImplementation(actual.createPostHogAdapter);
  return { ...actual, createPostHogAdapter };
});

const flagCalls: Array<{ adapter: unknown; key: string }> = [];

// `identify` is never called: the tests pass entities to `decide` themselves.
vi.mock("@/lib/feature-flags/identify", () => ({ identify: vi.fn() }));

vi.mock("flags/next", () => ({
  flag: (options: { adapter: unknown; key: string }) => {
    flagCalls.push({ adapter: options.adapter, key: options.key });
    return async () => undefined;
  },
}));

import { TelemetryLogger } from "@/features/telemetry";
import { PostHogFlagFactory } from "@/lib/feature-flags/factories/posthog-flag-factory";

/** PostHog slow, failing or down: the adapters `PostHogFlagFactory` hands `flags/next`. */
describe("PostHogFlagFactory when PostHog fails", () => {
  beforeEach(() => {
    flagCalls.length = 0;
    vi.stubEnv("POSTHOG_PROJECT_TOKEN", "phc_dummy_not_a_real_key");
    vi.stubEnv("POSTHOG_HOST", "https://eu.i.posthog.com");
  });

  // The 2026-12-07 incident: PostHog accepted connections and never answered, and every
  // server render waited about 9 s for `/flags` before falling back.
  describe("when PostHog accepts connections and never answers", () => {
    let warn: ReturnType<typeof vi.spyOn>;

    let factory: PostHogFlagFactory | undefined;

    beforeEach(async () => {
      factory = undefined;
      warn = vi.spyOn(TelemetryLogger, "warn").mockImplementation(() => {});
      vi.stubEnv("POSTHOG_HOST", await hangingHost());
    });

    /** Counts the decisions that reach posthog-node's value adapter. */
    function countEvaluations() {
      const evaluations = vi.fn();
      createPostHogAdapter.mockImplementationOnce(
        (options: Parameters<CreatePostHogAdapter>[0]) => {
          const adapter = real.createPostHogAdapter(options);
          const counted = () => {
            const value = adapter();
            return {
              decide: (params: Parameters<typeof value.decide>[0]) => {
                evaluations();
                return value.decide(params);
              },
            };
          };
          return Object.assign(counted, { payload: adapter.payload });
        },
      );
      return evaluations;
    }

    /** Decides the way `flags/next` does, through the adapter the factory handed it. */
    async function decide<T>(definition: {
      key: string;
      defaultValue: T;
      parsePayload?: (payload: unknown) => T;
    }) {
      factory ??= new PostHogFlagFactory();
      factory.createFlag(definition);
      const adapter = flagCalls.at(-1)?.adapter as {
        decide: (params: Record<string, unknown>) => Promise<T>;
      };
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

    // A page awaits several flags in a row: after the first times out, the rest take
    // their defaults without waiting for PostHog.
    it("does not ask posthog-node during the cooldown", async () => {
      // Arrange
      const evaluations = countEvaluations();
      await decide({ key: "white-labeling", defaultValue: false });

      // Act
      const { value, elapsedMs } = await decide({
        key: "ai-features",
        defaultValue: false,
      });

      // Assert
      expect(value).toBe(false);
      expect(elapsedMs).toBeLessThan(50);
      expect(evaluations).toHaveBeenCalledTimes(1);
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
        "Feature flags fell back to defaults: the flag provider failed",
        expect.objectContaining({ reason: "timeout" }),
        "endatix-hub.feature-flags",
      );
    });
  });

  // posthog-node swallows a failed `/flags` request, so the Hub reads it off the request.
  describe("flag requests", () => {
    let warn: ReturnType<typeof vi.spyOn>;
    let fetchStub: ReturnType<typeof vi.fn>;

    beforeEach(() => {
      warn = vi.spyOn(TelemetryLogger, "warn").mockImplementation(() => {});
      fetchStub = vi.fn(async () => new Response(null, { status: 503 }));
      vi.stubGlobal("fetch", fetchStub);
    });

    /** The `fetch` the factory hands posthog-node. */
    function observedFetch(factory = new PostHogFlagFactory()) {
      factory.createFlag({ key: "white-labeling", defaultValue: false });
      const options = createPostHogAdapter.mock.calls.at(-1)?.[0]
        .postHogOptions as {
        fetch: (url: string, init: RequestInit) => Promise<Response>;
      };
      return options.fetch;
    }

    it.each([503, 429, 401])(
      "reports a /flags request answered with HTTP %i",
      async (status) => {
        // Arrange
        fetchStub.mockResolvedValueOnce(new Response(null, { status }));

        // Act
        await observedFetch()("https://eu.i.posthog.com/flags/?v=2", {});

        // Assert
        expect(warn).toHaveBeenCalledWith(
          expect.any(String),
          { reason: "error", httpStatus: status },
          "endatix-hub.feature-flags",
        );
      },
    );

    it("reports a /flags request that times out, and rethrows it", async () => {
      // Arrange
      const timeout = Object.assign(
        new Error("Request timed out after 400ms"),
        {
          name: "AbortError",
        },
      );
      fetchStub.mockRejectedValueOnce(timeout);

      // Act
      const request = observedFetch()(
        "https://eu.i.posthog.com/flags/?v=2",
        {},
      );

      // Assert
      await expect(request).rejects.toBe(timeout);
      expect(warn).toHaveBeenCalledWith(
        expect.any(String),
        { reason: "timeout" },
        "endatix-hub.feature-flags",
      );
      expect(JSON.stringify(warn.mock.calls)).not.toContain("timed out");
    });

    it("ends the outage on a successful /flags request", async () => {
      // Arrange
      const observed = observedFetch();
      await observed("https://eu.i.posthog.com/flags/?v=2", {});
      fetchStub.mockResolvedValueOnce(new Response("{}", { status: 200 }));
      await observed("https://eu.i.posthog.com/flags/?v=2", {});

      // Act
      await observed("https://eu.i.posthog.com/flags/?v=2", {});

      // Assert
      expect(warn).toHaveBeenCalledTimes(2);
    });

    // posthog-node aborts the read at its 400 ms timeout and answers without the flag.
    // Headers alone are not a recovery: a page that awaits flags in a row would pay that
    // 400 ms for each one.
    it("starts the cooldown when a /flags body stalls", async () => {
      // Arrange
      const factory = new PostHogFlagFactory();
      const observed = observedFetch(factory);
      const controller = new AbortController();
      fetchStub.mockImplementationOnce(async () => stalledResponse(controller));
      const request = observed("https://eu.i.posthog.com/flags/?v=2", {
        signal: controller.signal,
      });

      // Act
      controller.abort(
        Object.assign(new Error("aborted"), { name: "AbortError" }),
      );

      // Assert
      await expect(request).rejects.toThrow("aborted");
      expect(warn).toHaveBeenCalledWith(
        expect.any(String),
        { reason: "timeout" },
        "endatix-hub.feature-flags",
      );
      const adapter = flagCalls.at(-1)?.adapter as {
        decide: (params: Record<string, unknown>) => Promise<boolean>;
      };
      const next = await adapter.decide({
        key: "white-labeling",
        entities: { distinctId: "anonymous" },
        defaultValue: false,
      });
      expect(next).toBe(false);
      expect(fetchStub).toHaveBeenCalledTimes(1);
    });

    it("hands posthog-node a successful /flags body unchanged", async () => {
      // Arrange
      const body = '{"flags":{"white-labeling":{"enabled":true}}}';
      fetchStub.mockResolvedValueOnce(
        new Response(body, {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      );

      // Act
      const response = await observedFetch()(
        "https://eu.i.posthog.com/flags/?v=2",
        {},
      );

      // Assert
      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toBe("application/json");
      await expect(response.text()).resolves.toBe(body);
    });

    it("leaves other PostHog requests alone", async () => {
      // Act
      await observedFetch()("https://eu.i.posthog.com/batch/", {});

      // Assert
      expect(warn).not.toHaveBeenCalled();
      expect(fetchStub).toHaveBeenCalledWith(
        "https://eu.i.posthog.com/batch/",
        {},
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

/** A 200 whose body never arrives, and fails when `controller` aborts, as fetch does. */
function stalledResponse(controller: AbortController): Response {
  const body = new ReadableStream({
    start(stream) {
      controller.signal.addEventListener("abort", () =>
        stream.error(controller.signal.reason),
      );
    },
  });
  return new Response(body, { status: 200 });
}
