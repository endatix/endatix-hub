import { flag } from "flags/next";
import { createPostHogAdapter, type PostHogEntities } from "@flags-sdk/posthog";
import type { FlagFactory, FlagDefinition } from "./flag-factory.interface";
import {
  readPublicEndatixEnv,
  resolvePostHogNodeHost,
} from "@/features/config/client-endatix-config";
import { identify } from "../identify";
import { errorMessage, FlagDecisionGuard } from "./flag-decision-guard";

/** Stands in for `defaultValue` so a PostHog miss stays distinguishable from a real payload. */
const PAYLOAD_MISS = Symbol("posthog.payload.miss");

/** A render waits this long for one flag, then takes its default. */
const FLAG_DECISION_TIMEOUT_MS = 500;
/** posthog-node's own `/flags` timeout, under the decision timeout so it can be logged. */
const FLAG_REQUEST_TIMEOUT_MS = 400;
/** After a failure, flags take their defaults this long without asking PostHog. */
const FLAG_OUTAGE_COOLDOWN_MS = 30_000;

type PostHogAdapter = ReturnType<typeof createPostHogAdapter>;
type DecideParams = Parameters<ReturnType<PostHogAdapter>["decide"]>[0];
interface Decider<T> {
  decide(params: DecideParams): Promise<T> | T;
}

/**
 * Hub env + host default. Package `postHogAdapter` latches env on first decide.
 *
 * With `POSTHOG_SECRET_KEY`, posthog-node evaluates flags locally from definitions it
 * polls every 30 s and keeps serving the last ones while PostHog is down. Every decision
 * goes through a {@link FlagDecisionGuard}, so PostHog being slow or down never holds a
 * render longer than {@link FLAG_DECISION_TIMEOUT_MS}.
 */
export class PostHogFlagFactory implements FlagFactory {
  private readonly adapter: PostHogAdapter;
  private readonly guard = new FlagDecisionGuard({
    timeoutMs: FLAG_DECISION_TIMEOUT_MS,
    cooldownMs: FLAG_OUTAGE_COOLDOWN_MS,
  });

  constructor() {
    const { posthogProjectToken, posthogHost } = readPublicEndatixEnv();
    // Server-only: never part of the public env projection.
    const secretKey = process.env.POSTHOG_SECRET_KEY?.trim();
    // Runtime + published .d.cts take `postHogKey`. ESM .d.ts in 1.0.1 still names
    // the field `posthogProjectToken`, so assert to the resolved parameter type.
    this.adapter = createPostHogAdapter({
      postHogKey: posthogProjectToken,
      postHogOptions: {
        host: resolvePostHogNodeHost(posthogHost),
        disableGeoip: true,
        featureFlagsRequestTimeoutMs: FLAG_REQUEST_TIMEOUT_MS,
        featureFlagsRequestMaxRetries: 0,
        enableLocalEvaluation: Boolean(secretKey),
        ...(secretKey ? { secretKey } : {}),
        fetch: observeFlagRequests(this.guard),
      },
    } as unknown as Parameters<typeof createPostHogAdapter>[0]);
  }

  createFlag<T>(definition: FlagDefinition<T>): () => Promise<T> {
    const usePayload =
      typeof definition.defaultValue === "object" ||
      Boolean(definition.parsePayload);
    const decider: Decider<T> = usePayload
      ? this.payloadAdapter(definition)
      : this.adapter();

    return flag<T, PostHogEntities>({
      key: definition.key,
      adapter: this.guarded(definition, decider),
      defaultValue: definition.defaultValue,
      identify,
    });
  }

  /**
   * Only `decide`: no `adapterId` or `bulkDecide`, so `flags/next` never evaluates these
   * in bulk around the guard.
   */
  private guarded<T>(definition: FlagDefinition<T>, decider: Decider<T>) {
    return {
      decide: (params: DecideParams) =>
        this.guard.decide(definition.key, definition.defaultValue, async () =>
          decider.decide(params),
        ),
    };
  }

  /**
   * `parsePayload` may only ever see raw PostHog JSON. The v1 adapter substitutes
   * `defaultValue` inside its own `decide()`, so parsing the flag's result would hand the
   * parser Hub's typed default whenever PostHog omits the flag — transforming it, or
   * throwing. Passing a sentinel default instead makes the miss detectable, and the real
   * default is returned untouched.
   *
   * No `adapterId`, so the SDK never batches these: each parser belongs to one definition,
   * and a shared id would route another flag's payload through it.
   */
  private payloadAdapter<T>(definition: FlagDefinition<T>) {
    const parse = definition.parsePayload;
    if (!parse) {
      return this.adapter.payload<T>();
    }

    const raw = this.adapter.payload<unknown>();
    return {
      decide: async (params: Parameters<typeof raw.decide>[0]) => {
        const payload = await raw.decide({
          ...params,
          defaultValue: PAYLOAD_MISS,
        });
        return payload === PAYLOAD_MISS
          ? definition.defaultValue
          : parse(payload);
      },
    };
  }
}

/**
 * posthog-node answers without the flag when a `/flags` request fails, so the request
 * itself is where the failure shows. Definition polls are left alone: while they fail,
 * flags evaluated locally keep the last definitions.
 */
function observeFlagRequests(guard: FlagDecisionGuard) {
  return async (url: string, options: RequestInit): Promise<Response> => {
    if (!isRemoteEvaluation(url)) return fetch(url, options);
    try {
      const response = await fetch(url, options);
      if (response.status >= 500)
        guard.reportFailure("error", `HTTP ${response.status}`);
      return response;
    } catch (error) {
      guard.reportFailure(
        isTimeout(error) ? "timeout" : "error",
        errorMessage(error),
      );
      throw error;
    }
  };
}

function isTimeout(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.name === "AbortError" || error.name === "TimeoutError")
  );
}

/** `${host}/flags/?v=…`, not `${host}/flags/definitions`. */
function isRemoteEvaluation(url: string): boolean {
  return new URL(url).pathname.endsWith("/flags/");
}
