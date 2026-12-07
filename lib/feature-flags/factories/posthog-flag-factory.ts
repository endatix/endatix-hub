import { flag } from "flags/next";
import { createPostHogAdapter, type PostHogEntities } from "@flags-sdk/posthog";
import type { FlagFactory, FlagDefinition } from "./flag-factory.interface";
import {
  readPublicEndatixEnv,
  resolvePostHogNodeHost,
} from "@/features/config/client-endatix-config";
import { identify } from "../identify";
import {
  errorMessage,
  FlagDecisionGuard,
  type FlagFailureReason,
} from "./flag-decision-guard";

/** Stands in for `defaultValue` so a PostHog miss stays distinguishable from a real payload. */
const PAYLOAD_MISS = Symbol("posthog.payload.miss");

/** A render waits this long for one flag, then takes its default. */
export const FLAG_DECISION_TIMEOUT_MS = 500;
/** posthog-node's own `/flags` timeout, under the decision timeout so it can be logged. */
export const FLAG_REQUEST_TIMEOUT_MS = 400;
/** After a failure, flags wait only {@link LOCAL_ANSWER_TIMEOUT_MS} (or not at all) this long. */
export const FLAG_OUTAGE_COOLDOWN_MS = 30_000;
/** During the cooldown, time for an answer from the definitions in memory. */
export const LOCAL_ANSWER_TIMEOUT_MS = 50;
/** posthog-node 5.45 never aborts its definitions request, so a hung one would block it. */
export const DEFINITIONS_REQUEST_TIMEOUT_MS = 10_000;

type PostHogAdapter = ReturnType<typeof createPostHogAdapter>;
interface Decider<T, P> {
  decide(params: P): Promise<T> | T;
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
  private readonly guard: FlagDecisionGuard;
  /** A definitions poll has succeeded, so posthog-node can answer from memory. */
  private definitionsLoaded = false;

  constructor() {
    const { posthogProjectToken, posthogHost } = readPublicEndatixEnv();
    // Server-only: never part of the public env projection.
    const secretKey = process.env.POSTHOG_SECRET_KEY?.trim();
    this.guard = new FlagDecisionGuard({
      timeoutMs: FLAG_DECISION_TIMEOUT_MS,
      cooldownMs: FLAG_OUTAGE_COOLDOWN_MS,
      // Without definitions in memory there is nothing to answer from while PostHog is
      // down, and an evaluation left waiting on the first load would send `/flags` later.
      cooldownTimeoutMs: () =>
        this.definitionsLoaded ? LOCAL_ANSWER_TIMEOUT_MS : 0,
    });
    // Runtime + published .d.cts take `postHogKey`. ESM .d.ts in 1.0.1 still names
    // the field `posthogProjectToken`, so assert to the resolved parameter type.
    this.adapter = createPostHogAdapter({
      postHogKey: posthogProjectToken,
      postHogOptions: postHogOptions(posthogHost, secretKey, {
        guard: this.guard,
        onDefinitionsLoaded: () => {
          this.definitionsLoaded = true;
        },
      }),
    } as unknown as Parameters<typeof createPostHogAdapter>[0]);
  }

  /**
   * The adapter has only `decide`: no `adapterId` or `bulkDecide`, so `flags/next` never
   * evaluates these in bulk around the guard.
   */
  createFlag<T>(definition: FlagDefinition<T>): () => Promise<T> {
    return flag<T, PostHogEntities>({
      key: definition.key,
      adapter: definition.parsePayload
        ? this.parsingAdapter(definition, definition.parsePayload)
        : this.guarded(
            definition.key,
            definition.defaultValue,
            this.decider(definition),
          ),
      defaultValue: definition.defaultValue,
      identify,
    });
  }

  private decider<T>(definition: FlagDefinition<T>) {
    return typeof definition.defaultValue === "object"
      ? this.adapter.payload<T>()
      : this.adapter();
  }

  private guarded<T, P>(key: string, defaultValue: T, decider: Decider<T, P>) {
    return {
      decide: (params: P) =>
        this.guard.decide(key, defaultValue, async () =>
          decider.decide(params),
        ),
    };
  }

  /**
   * `parsePayload` may only ever see raw PostHog JSON. The v1 adapter substitutes
   * `defaultValue` inside its own `decide()`, so parsing the flag's result would hand the
   * parser Hub's typed default whenever PostHog omits the flag — transforming it, or
   * throwing. Passing a sentinel default instead makes the miss detectable, and the real
   * default is returned untouched. The parser runs outside the guard: a parser that
   * throws is that flag's problem, which `flags/next` reports, not a PostHog outage.
   */
  private parsingAdapter<T>(
    definition: FlagDefinition<T>,
    parse: (payload: unknown) => T,
  ) {
    const payloads = this.adapter.payload<unknown>();
    const raw = this.guarded(definition.key, PAYLOAD_MISS, payloads);
    return {
      decide: async (params: Parameters<typeof payloads.decide>[0]) => {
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

interface FlagRequestObserver {
  readonly guard: FlagDecisionGuard;
  readonly onDefinitionsLoaded: () => void;
}

function postHogOptions(
  host: string,
  secretKey: string | undefined,
  observer: FlagRequestObserver,
) {
  return {
    host: resolvePostHogNodeHost(host),
    disableGeoip: true,
    featureFlagsRequestTimeoutMs: FLAG_REQUEST_TIMEOUT_MS,
    featureFlagsRequestMaxRetries: 0,
    enableLocalEvaluation: Boolean(secretKey),
    ...(secretKey ? { secretKey } : {}),
    fetch: observeFlagRequests(observer),
  };
}

/**
 * posthog-node answers without the flag when a `/flags` request fails, so the request
 * itself is where the failure shows. A failed definitions poll starts no cooldown: flags
 * evaluated locally keep the last definitions. Any successful flag request ends an outage.
 */
function observeFlagRequests(observer: FlagRequestObserver) {
  return async (url: string, options: RequestInit): Promise<Response> => {
    const remote = isRemoteEvaluation(url);
    if (!remote && !isDefinitionsPoll(url)) return fetch(url, options);
    try {
      const response = await fetch(url, remote ? options : bounded(options));
      reportStatus(observer, remote, response.status);
      return response;
    } catch (error) {
      if (remote)
        observer.guard.reportFailure(failureReason(error), errorMessage(error));
      throw error;
    }
  };
}

/** 2xx and 304 (definitions not modified) are successes. */
function reportStatus(
  { guard, onDefinitionsLoaded }: FlagRequestObserver,
  remote: boolean,
  status: number,
): void {
  if (status < 400) {
    guard.reportRecovery();
    if (!remote) onDefinitionsLoaded();
  } else if (remote) {
    guard.reportFailure("error", `HTTP ${status}`);
  }
}

function bounded(options: RequestInit): RequestInit {
  const timeout = AbortSignal.timeout(DEFINITIONS_REQUEST_TIMEOUT_MS);
  const signal = options.signal
    ? AbortSignal.any([options.signal, timeout])
    : timeout;
  return { ...options, signal };
}

function failureReason(error: unknown): FlagFailureReason {
  const timedOut =
    error instanceof Error &&
    (error.name === "AbortError" || error.name === "TimeoutError");
  return timedOut ? "timeout" : "error";
}

/** `${host}/flags/?v=…` */
function isRemoteEvaluation(url: string): boolean {
  return new URL(url).pathname.endsWith("/flags/");
}

/** `${host}/flags/definitions?token=…` */
function isDefinitionsPoll(url: string): boolean {
  return new URL(url).pathname.endsWith("/flags/definitions");
}
