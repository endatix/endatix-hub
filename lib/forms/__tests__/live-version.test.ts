import { describe, expect, it } from "vitest";
import type { Form } from "@/types";
import { lastChangedAt, sendsLiveVersion } from "../live-version";

const SAVED = "2026-12-20T10:00:00.123456Z";
const EDITED = "2026-12-20T10:00:00.5Z";

describe("lastChangedAt", () => {
  it.each([
    ["the draft was edited after the form", SAVED, EDITED, EDITED],
    ["the form changed after the draft", EDITED, SAVED, EDITED],
    ["there is no draft", SAVED, null, SAVED],
    ["an older API sends no draft date", SAVED, undefined, SAVED],
    ["only the draft has a date", undefined, EDITED, EDITED],
    ["neither has a date", undefined, null, undefined],
  ])("when %s", (_, modifiedAt, draftModifiedAt, latest) => {
    // Arrange
    const form = { modifiedAt, draftModifiedAt } as unknown as Form;

    // Act & Assert
    expect(lastChangedAt(form)?.getTime()).toBe(
      latest && new Date(latest).getTime(),
    );
  });
});

describe("sendsLiveVersion", () => {
  it.each([
    [{ draftModifiedAt: EDITED }, true],
    [{ draftModifiedAt: null }, true],
    [{}, false],
  ])("of %o is %s", (form, sends) => {
    // Act & Assert
    expect(sendsLiveVersion(form)).toBe(sends);
  });
});
