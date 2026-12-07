import { TelemetryLogger } from "@/features/telemetry";

export type FlagFailureReason = "timeout" | "error";

export interface FlagDecisionGuardOptions {
  /** How long a render waits for one flag before it takes the default. */
  readonly timeoutMs: number;
  /** After a failure, how long flags take their defaults without asking the provider. */
  readonly cooldownMs: number;
}

const LOGGER = "endatix-hub.feature-flags";

/**
 * Keeps a slow or unreachable flag provider from holding up a render. A decision that
 * does not settle within `timeoutMs`, or that fails, gives the flag's `defaultValue`.
 * A failure also starts a cooldown, so a page that awaits several flags in a row does
 * not wait out each one. One warning per outage: the next is logged only after a
 * decision settled in time with no failure reported meanwhile.
 */
export class FlagDecisionGuard {
  private skipUntil = 0;
  private inOutage = false;
  private failures = 0;

  constructor(private readonly options: FlagDecisionGuardOptions) {}

  async decide<T>(
    key: string,
    defaultValue: T,
    decision: () => Promise<T>,
  ): Promise<T> {
    if (Date.now() < this.skipUntil) return defaultValue;
    const failuresBefore = this.failures;
    try {
      const value = await withDeadline(decision(), this.options.timeoutMs);
      if (value !== TIMED_OUT) return this.answered(value, failuresBefore);
      const detail = `no answer within ${this.options.timeoutMs} ms`;
      this.reportFailure("timeout", detail, key);
    } catch (error) {
      this.reportFailure("error", errorMessage(error), key);
    }
    return defaultValue;
  }

  /** posthog-node answers even after a failed request, so only a clean answer ends an outage. */
  private answered<T>(value: T, failuresBefore: number): T {
    if (this.failures === failuresBefore) this.inOutage = false;
    return value;
  }

  /** A provider request failed: flags take their defaults for the cooldown. */
  reportFailure(reason: FlagFailureReason, detail: string, key?: string): void {
    this.failures += 1;
    this.skipUntil = Date.now() + this.options.cooldownMs;
    if (this.inOutage) return;
    this.inOutage = true;
    const subject = key ? `Feature flag "${key}"` : "Feature flags";
    TelemetryLogger.warn(
      `${subject} fell back to defaults for ${this.options.cooldownMs / 1000} s: the flag provider failed (${detail})`,
      key ? { flag: key, reason } : { reason },
      LOGGER,
    );
  }
}

const TIMED_OUT = Symbol("flag-decision.timed-out");

/** `promise`'s value, or `TIMED_OUT` when it has not settled within `timeoutMs`. */
async function withDeadline<T>(
  promise: Promise<T>,
  timeoutMs: number,
): Promise<T | typeof TIMED_OUT> {
  // The provider may still fail after the deadline has passed; that answer is unused.
  promise.catch(() => {});
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timedOut = new Promise<typeof TIMED_OUT>((resolve) => {
    timer = setTimeout(() => resolve(TIMED_OUT), timeoutMs);
  });
  try {
    return await Promise.race([promise, timedOut]);
  } finally {
    clearTimeout(timer);
  }
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
