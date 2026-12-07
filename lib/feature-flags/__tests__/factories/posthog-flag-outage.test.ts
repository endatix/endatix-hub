import { once } from "node:events";
import { createServer as createHttpServer } from "node:http";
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
    vi.stubEnv("POSTHOG_SECRET_KEY", "");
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

    // An evaluation left waiting on the first definitions load would send `/flags` once
    // that load gives up, so during the cooldown posthog-node is not asked at all.
    it("does not ask posthog-node during the cooldown before definitions load", async () => {
      // Arrange
      vi.stubEnv("POSTHOG_SECRET_KEY", "phs_dummy_not_a_real_key");
      const evaluations = countEvaluations();
      await decide({ key: "white-labeling", defaultValue: false });

      // Act
      const { value } = await decide({
        key: "ai-features",
        defaultValue: false,
      });

      // Assert
      expect(value).toBe(false);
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
        expect.stringContaining("fell back to defaults"),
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
    function observedFetch() {
      new PostHogFlagFactory();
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
          expect.stringContaining(`HTTP ${status}`),
          { reason: "error" },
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
        expect.stringContaining("timed out"),
        { reason: "timeout" },
        "endatix-hub.feature-flags",
      );
    });

    // Local evaluation keeps the last definitions while a poll fails.
    it("does not report a failed definitions poll", async () => {
      // Act
      await observedFetch()(
        "https://eu.i.posthog.com/flags/definitions?token=phc&send_cohorts",
        {},
      );

      // Assert
      expect(warn).not.toHaveBeenCalled();
    });

    // posthog-node 5.45 clears its own abort timer before the request settles.
    it("gives a definitions poll a deadline of its own", async () => {
      // Act
      await observedFetch()(
        "https://eu.i.posthog.com/flags/definitions?token=phc&send_cohorts",
        { signal: new AbortController().signal },
      );

      // Assert
      const init = fetchStub.mock.calls[0]?.[1] as RequestInit;
      expect(init.signal).toBeInstanceOf(AbortSignal);
      expect(init.signal?.aborted).toBe(false);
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

  // With the secret key, a render makes no `/flags` request, and the last values stay
  // while PostHog fails.
  describe("with local evaluation", () => {
    let flagRequests: number;

    beforeEach(async () => {
      vi.spyOn(TelemetryLogger, "warn").mockImplementation(() => {});
      vi.stubEnv("POSTHOG_SECRET_KEY", "phs_dummy_not_a_real_key");
      flagRequests = 0;
      const host = await definitionsHost(() => {
        flagRequests += 1;
      });
      vi.stubEnv("POSTHOG_HOST", host);
    });

    async function decide(key: string) {
      const factory = new PostHogFlagFactory();
      factory.createFlag({ key, defaultValue: false });
      const adapter = flagCalls.at(-1)?.adapter as {
        decide: (params: Record<string, unknown>) => Promise<boolean>;
      };
      const decideAgain = async (otherKey: string) => {
        factory.createFlag({ key: otherKey, defaultValue: false });
        const other = flagCalls.at(-1)?.adapter as typeof adapter;
        return other.decide({
          key: otherKey,
          entities: { distinctId: "anonymous" },
          defaultValue: false,
        });
      };
      const value = await adapter.decide({
        key,
        entities: { distinctId: "anonymous" },
        defaultValue: false,
      });
      return { value, decideAgain };
    }

    it("decides from the definitions without a /flags request", async () => {
      // Act
      const { value } = await decide("white-labeling");

      // Assert
      expect(value).toBe(true);
      expect(flagRequests).toBe(0);
    });

    it("keeps serving known values after a /flags request failed", async () => {
      // Arrange: a person-property flag needs /flags, which answers 503.
      const { decideAgain } = await decide("needs-person-properties");

      // Act
      const value = await decideAgain("white-labeling");

      // Assert
      expect(flagRequests).toBe(1);
      expect(value).toBe(true);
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

/**
 * A local PostHog that serves flag definitions (`white-labeling` on for everyone, and a
 * flag that needs person properties) and answers every `/flags` request with HTTP 503.
 */
async function definitionsHost(onFlagRequest: () => void): Promise<string> {
  const definitions = {
    flags: [
      flagDefinition(1, "white-labeling", []),
      flagDefinition(2, "needs-person-properties", [
        { key: "email", type: "person", value: "a@b.c", operator: "exact" },
      ]),
    ],
    group_type_mapping: {},
    cohorts: {},
  };
  const server = createHttpServer((req, res) => {
    if (req.url?.startsWith("/flags/definitions")) {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(definitions));
      return;
    }
    if (req.url?.startsWith("/flags/")) onFlagRequest();
    res.writeHead(503).end();
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  onTestFinished(() => {
    server.closeAllConnections();
    server.close();
  });
  const address = server.address();
  if (!address || typeof address === "string")
    throw new Error("Expected a TCP listener");
  return `http://127.0.0.1:${address.port}`;
}

function flagDefinition(id: number, key: string, properties: unknown[]) {
  return {
    id,
    key,
    active: true,
    filters: { groups: [{ properties, rollout_percentage: 100 }] },
  };
}
