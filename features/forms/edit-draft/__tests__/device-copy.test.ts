// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { beforeEach, expect, it, vi } from "vitest";
import type { FormDraft } from "@/lib/endatix-api/forms/draft-types";
import { stubWebLocks } from "@/test/stubs/web-locks";
import { withDeviceCopy } from "../device-copy";

const scope = JSON.stringify(["1", "ann", "42"]);
const head = { version: "7", contentHash: "seven", jsonData: "{}" } as FormDraft;

beforeEach(() => {
  stubWebLocks();
});

it("opens for the next designer also when the one before it failed", async () => {
  // Arrange
  withDeviceCopy([scope, "Survey", head], () => {
    throw new Error("The designer before it failed.");
  });

  // Act
  const next = vi.fn();
  withDeviceCopy([scope, "Survey", head], next);

  // Assert
  await vi.waitFor(() => expect(next).toHaveBeenCalledOnce());
});
