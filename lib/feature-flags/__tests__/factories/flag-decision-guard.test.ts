import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TelemetryLogger } from "@/features/telemetry";
import { FlagDecisionGuard } from "@/lib/feature-flags/factories/flag-decision-guard";

const TIMEOUT_MS = 500;
const COOLDOWN_MS = 30_000;

const never = () => new Promise<boolean>(() => {});
const fails = () => Promise.reject(new Error("connection refused"));

describe("FlagDecisionGuard", () => {
  let warn: ReturnType<typeof vi.spyOn>;
  let guard: FlagDecisionGuard;

  beforeEach(() => {
    vi.useFakeTimers();
    warn = vi.spyOn(TelemetryLogger, "warn").mockImplementation(() => {});
    guard = new FlagDecisionGuard({
      timeoutMs: TIMEOUT_MS,
      cooldownMs: COOLDOWN_MS,
      cooldownTimeoutMs: () => 0,
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  /** Starts a decision and lets the guard's timer run out. */
  async function decideAfterTimeout(
    decision: () => Promise<boolean>,
    on = guard,
  ) {
    const result = on.decide("white-labeling", false, decision);
    await vi.advanceTimersByTimeAsync(TIMEOUT_MS);
    return result;
  }

  it("returns the provider's value when it answers in time", async () => {
    // Act & Assert
    await expect(
      guard.decide("white-labeling", false, async () => true),
    ).resolves.toBe(true);
    expect(warn).not.toHaveBeenCalled();
  });

  it("returns the default when the provider does not answer in time", async () => {
    // Act & Assert
    await expect(decideAfterTimeout(never)).resolves.toBe(false);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("white-labeling"),
      { flag: "white-labeling", reason: "timeout" },
      "endatix-hub.feature-flags",
    );
  });

  it("returns the default when the provider fails", async () => {
    // Act & Assert
    await expect(guard.decide("white-labeling", false, fails)).resolves.toBe(
      false,
    );
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("connection refused"),
      { flag: "white-labeling", reason: "error" },
      "endatix-hub.feature-flags",
    );
  });

  // A page awaits several flags in a row. Waiting out each one would add up past the
  // render budget, so after a failure the guard answers with defaults straight away.
  it("skips the provider during the cooldown after a failure", async () => {
    // Arrange
    await decideAfterTimeout(never);
    const decision = vi.fn(async () => true);

    // Act
    const value = await guard.decide("ai-features", false, decision);

    // Assert
    expect(value).toBe(false);
    expect(decision).not.toHaveBeenCalled();
  });

  // With local evaluation, posthog-node still knows the last values while PostHog is down.
  describe("with a cooldown budget", () => {
    let local: FlagDecisionGuard;

    beforeEach(() => {
      local = new FlagDecisionGuard({
        timeoutMs: TIMEOUT_MS,
        cooldownMs: COOLDOWN_MS,
        cooldownTimeoutMs: () => 50,
      });
    });

    it("still serves an answer the provider has at hand", async () => {
      // Arrange
      await decideAfterTimeout(never, local);

      // Act
      const value = await local.decide("ai-features", false, async () => true);

      // Assert
      expect(value).toBe(true);
    });

    it("waits only the budget for a provider that does not answer", async () => {
      // Arrange
      local.reportFailure("error", "HTTP 503");
      const value = local.decide("ai-features", false, never);

      // Act
      await vi.advanceTimersByTimeAsync(50);

      // Assert
      await expect(value).resolves.toBe(false);
    });

    it("keeps the cooldown after an answer at hand", async () => {
      // Arrange
      local.reportFailure("error", "HTTP 503");
      await local.decide("ai-features", false, async () => true);
      const value = local.decide("white-labeling", false, never);

      // Act
      await vi.advanceTimersByTimeAsync(50);

      // Assert
      await expect(value).resolves.toBe(false);
    });
  });

  it("asks the provider again once the cooldown has passed", async () => {
    // Arrange
    await decideAfterTimeout(never);
    await vi.advanceTimersByTimeAsync(COOLDOWN_MS);

    // Act
    const value = await guard.decide("white-labeling", false, async () => true);

    // Assert
    expect(value).toBe(true);
  });

  it("warns once per outage, not once per evaluation", async () => {
    // Act
    await Promise.all([decideAfterTimeout(never), decideAfterTimeout(never)]);
    await vi.advanceTimersByTimeAsync(COOLDOWN_MS);
    await decideAfterTimeout(never);

    // Assert
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("warns again for a new outage after a provider request succeeded", async () => {
    // Arrange
    await decideAfterTimeout(never);
    await vi.advanceTimersByTimeAsync(COOLDOWN_MS);
    guard.reportRecovery();

    // Act
    await decideAfterTimeout(never);

    // Assert
    expect(warn).toHaveBeenCalledTimes(2);
  });

  // posthog-node swallows a failed `/flags` request and answers without the flag, so the
  // factory reports the request itself.
  it("starts the cooldown on a failure reported from a provider request", async () => {
    // Arrange
    guard.reportFailure("error", "HTTP 503");
    const decision = vi.fn(async () => true);

    // Act
    const value = await guard.decide("white-labeling", false, decision);

    // Assert
    expect(value).toBe(false);
    expect(decision).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("HTTP 503"),
      { reason: "error" },
      "endatix-hub.feature-flags",
    );
  });
  // posthog-node answers without the flag after a failed `/flags` request, and answers
  // locally evaluated flags while PostHog is down: neither is a recovery.
  it("does not count an answer as a recovery", async () => {
    // Arrange
    await decideAfterTimeout(never);
    await vi.advanceTimersByTimeAsync(COOLDOWN_MS);
    await guard.decide("white-labeling", false, async () => true);

    // Act
    await decideAfterTimeout(never);

    // Assert
    expect(warn).toHaveBeenCalledTimes(1);
  });
});
