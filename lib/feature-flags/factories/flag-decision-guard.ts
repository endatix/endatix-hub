import { TelemetryLogger } from "@/features/telemetry";

export type FlagFailureReason = "timeout" | "error";

export interface FlagDecisionGuardOptions {
  /** How long a render waits for one flag before it takes the default. */
  readonly timeoutMs: number;
  /** How long the cooldown after a failure lasts. */
  readonly cooldownMs: number;
  /**
   * How long a render waits for one flag during the cooldown, asked at each decision.
   * 0 takes the default without asking the provider. Above 0 suits a provider that can
   * still answer from memory.
   */
  readonly cooldownTimeoutMs: () => number;
}

const LOGGER = "endatix-hub.feature-flags";
const TIMED_OUT = Symbol("flag-decision.timed-out");

/**
 * Keeps a slow or unreachable flag provider from holding up a render. A decision that
 * does not settle within `timeoutMs`, or that fails, gives the flag's `defaultValue`.
 * A failure starts a cooldown with the shorter `cooldownTimeoutMs`, so a page that awaits
 * several flags in a row does not wait out each one. One warning per outage: an outage
 * ends when the provider reports a successful request.
 */
export class FlagDecisionGuard {
  private cooldownUntil = 0;
  private inOutage = false;

  constructor(private readonly options: FlagDecisionGuardOptions) {}

  async decide<T>(
    key: string,
    defaultValue: T,
    decision: () => Promise<T>,
  ): Promise<T> {
    const timeoutMs = this.currentTimeoutMs();
    if (timeoutMs === 0) return defaultValue;
    try {
      const value = await withDeadline(decision(), timeoutMs);
      if (value !== TIMED_OUT) return value;
      this.reportFailure("timeout", `no answer within ${timeoutMs} ms`, key);
    } catch (error) {
      this.reportFailure("error", errorMessage(error), key);
    }
    return defaultValue;
  }

  /** A provider request failed: the cooldown starts, and a new outage is logged. */
  reportFailure(reason: FlagFailureReason, detail: string, key?: string): void {
    this.cooldownUntil = Date.now() + this.options.cooldownMs;
    if (this.inOutage) return;
    this.inOutage = true;
    const subject = key ? `Feature flag "${key}"` : "Feature flags";
    TelemetryLogger.warn(
      `${subject} fell back to defaults: the flag provider failed (${detail})`,
      { reason, ...(key ? { flag: key } : {}) },
      LOGGER,
    );
  }

  /** A provider request succeeded: the next failure is a new outage. */
  reportRecovery(): void {
    this.inOutage = false;
  }

  private currentTimeoutMs(): number {
    return Date.now() < this.cooldownUntil
      ? this.options.cooldownTimeoutMs()
      : this.options.timeoutMs;
  }
}

/** `promise`'s value, or `TIMED_OUT` when it has not settled within `timeoutMs`. */
async function withDeadline<T>(
  promise: Promise<T>,
  timeoutMs: number,
): Promise<T | typeof TIMED_OUT> {
  promise.catch(() => {
    // A failure after the deadline has passed: the default is already served.
  });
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
