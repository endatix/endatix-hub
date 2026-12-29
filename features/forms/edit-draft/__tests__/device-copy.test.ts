// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { webcrypto } from "node:crypto";
import { beforeEach, expect, it, vi } from "vitest";
import type { FormDraft } from "@/lib/endatix-api/forms/draft-types";
import { openTabCopy } from "@/lib/survey-features/draft-autosave/draft-copies";
import { stubWebLocks } from "@/test/stubs/web-locks";
import { withDeviceCopy, type DeviceCopy } from "../device-copy";

const scope = JSON.stringify(["1", "ann", "42"]);
const head = {
  version: "7",
  contentHash: "seven",
  jsonData: "{}",
} as FormDraft;

let page: ReturnType<typeof stubWebLocks>;
beforeEach(() => {
  page = stubWebLocks();
  vi.stubGlobal("crypto", webcrypto);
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

it("leaves the copy to the next designer when it could not be compared with the draft", async () => {
  // Arrange
  const tab = await openTabCopy(scope, "Survey");
  // Its tidying up ends while the tab still lives.
  await new Promise((resolve) => setTimeout(resolve, 20));
  const base = { version: "6", contentHash: "six" };
  await tab.keep({ survey: '{"title":"Mine"}', base, sentHash: "sent" });
  page.closePage();
  vi.spyOn(webcrypto.subtle, "digest").mockRejectedValueOnce(new Error("busy"));
  const opened: (DeviceCopy | undefined)[] = [];
  const open = () =>
    withDeviceCopy([scope, "Survey", head], (copy) => {
      opened.push(copy);
    });

  // Act
  open();
  open();

  // Assert
  await vi.waitFor(() => expect(opened).toHaveLength(2));
  expect(opened[0]).toBeUndefined();
  expect(opened[1]?.left?.survey).toBe('{"title":"Mine"}');
});
