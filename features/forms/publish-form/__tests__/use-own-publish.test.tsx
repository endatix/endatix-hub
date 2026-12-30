import { renderHook } from "@testing-library/react";
import { expect, it } from "vitest";
import type { FormDraft } from "@/lib/endatix-api/forms/draft-types";
import type { PublishOutcome } from "../publish-draft";
import { useOwnPublish } from "../use-own-publish";

const draftOf = (version: string) => ({ version }) as FormDraft;
const LOST: PublishOutcome = { kind: "unconfirmed", message: "Lost." };
const FAILED: PublishOutcome = { kind: "failed", message: "No." };
const own = () => renderHook(() => useOwnPublish()).result.current;

it("takes a running publication of a draft it never published for another's", () => {
  // Act & Assert
  expect(own().mayBeOwn(draftOf("3"))).toBe(false);
});

it("remembers the draft of a publish whose end it never learned, and no other", async () => {
  // Arrange
  const { track, mayBeOwn } = own();

  // Act
  await track(draftOf("3"), async () => LOST);

  // Assert
  expect(mayBeOwn(draftOf("3"))).toBe(true);
  expect(mayBeOwn(draftOf("4"))).toBe(false);
});

it("remembers it when the publish broke off", async () => {
  // Arrange
  const { track, mayBeOwn } = own();

  // Act
  await track(draftOf("3"), () => Promise.reject(new Error("broke"))).catch(
    () => {},
  );

  // Assert
  expect(mayBeOwn(draftOf("3"))).toBe(true);
});

it("keeps the earlier one when another try fails", async () => {
  // Arrange
  const { track, mayBeOwn } = own();
  await track(draftOf("3"), async () => LOST);

  // Act
  await track(draftOf("3"), async () => FAILED);

  // Assert
  expect(mayBeOwn(draftOf("3"))).toBe(true);
});

it("does not take over another's publication that it lost sight of", async () => {
  // Arrange
  const { track, mayBeOwn } = own();

  // Act
  const { isOwn } = await track(draftOf("3"), async () => ({
    ...LOST,
    isOthers: true,
  }));

  // Assert
  expect(isOwn).toBe(false);
  expect(mayBeOwn(draftOf("3"))).toBe(false);
});
