import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TelemetryLogger } from "@/features/telemetry";
import { FlagDecisionGuard } from "@/lib/feature-flags/factories/flag-decision-guard";

const TIMEOUT_MS = 500;
const MESSAGE = "Feature flags fell back to defaults: the flag provider failed";
const LOGGER = "endatix-hub.feature-flags";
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
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  /** Starts a decision and lets the guard's timer run out. */
  async function decideAfterTimeout(decision: () => Promise<boolean>) {
    const result = guard.decide("white-labeling", false, decision);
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
      MESSAGE,
      { reason: "timeout", flag: "white-labeling", timeoutMs: TIMEOUT_MS },
      LOGGER,
    );
  });

  // The provider's error text can carry anything a request saw, so it is never logged.
  it("returns the default when the provider fails, without logging its error text", async () => {
    // Act & Assert
    await expect(guard.decide("white-labeling", false, fails)).resolves.toBe(
      false,
    );
    expect(warn).toHaveBeenCalledWith(
      MESSAGE,
      { reason: "error", flag: "white-labeling" },
      LOGGER,
    );
    expect(JSON.stringify(warn.mock.calls)).not.toContain("connection refused");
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
    guard.reportFailure("error", { httpStatus: 503 });
    const decision = vi.fn(async () => true);

    // Act
    const value = await guard.decide("white-labeling", false, decision);

    // Assert
    expect(value).toBe(false);
    expect(decision).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith(
      MESSAGE,
      { reason: "error", httpStatus: 503 },
      LOGGER,
    );
  });

  // posthog-node answers without the flag after a failed `/flags` request: that is not a
  // recovery.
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
