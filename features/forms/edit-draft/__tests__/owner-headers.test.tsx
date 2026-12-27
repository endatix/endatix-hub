import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { checkDraft } from "../../publish-form/check-run";
import { useDraftChanges } from "../../publish-form/use-draft-changes";
import { useRunningPublication } from "../../publish-form/use-running-publication";
import { ownerFrom } from "../owner-headers";

const owner = { formId: "42", scope: '["1","ü 7","42"]' };
const draft = { version: "8" };
const { signal } = new AbortController();
const answer = {
  id: "70",
  completedAt: "2026-12-27",
  status: "completed",
  draft,
};
const sent = vi.fn<typeof fetch>();

beforeEach(() => {
  sent.mockReset().mockImplementation(async () => Response.json(answer));
  vi.stubGlobal("fetch", sent);
});

it.each<[string, () => unknown]>([
  ["check a draft", () => checkDraft({ owner, draft, signal })],
  [
    "look for a running publication",
    () => renderHook(() => useRunningPublication(owner)).result.current.find(),
  ],
  [
    "read the changes",
    () => renderHook(() => useDraftChanges(owner, "list", draft)),
  ],
])("names the designer in a header to %s", async (_, act) => {
  // Act
  act();

  // Assert
  await waitFor(() => expect(sent).toHaveBeenCalled());
  const [url, init] = sent.mock.calls[0];
  expect(ownerFrom(new Headers(init?.headers), "42")).toEqual(owner);
  expect(String(url)).not.toMatch(/scope|%22/i);
});

it("names the designer again each time it follows a check", async () => {
  // Arrange
  vi.useFakeTimers();
  const unfinished = { id: "70", status: "checking" };
  sent.mockResolvedValueOnce(Response.json(unfinished));

  // Act
  const checked = checkDraft({ owner, draft, signal });
  await vi.runAllTimersAsync();
  await checked;
  vi.useRealTimers();

  // Assert
  expect(sent).toHaveBeenCalledTimes(2);
  const [url, init] = sent.mock.calls[1];
  expect(String(url)).toMatch(/check-run\?id=70$/);
  expect(ownerFrom(new Headers(init?.headers), "42")).toEqual(owner);
});
