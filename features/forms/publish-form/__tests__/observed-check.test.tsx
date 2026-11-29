import { expect, it, vi } from "vitest";
import { Result } from "@/lib/result";
import type { FormPublicationCheck } from "@/lib/endatix-api/forms/types";
import { CheckRun } from "../check-run";
import { readEditorCheck, startCheck } from "../publication.action";

vi.mock("../publication.action", () => ({readEditorCheck:vi.fn(), startCheck:vi.fn(), latestCheck:vi.fn(), readCheck:vi.fn()}));
const source = {formId:"16", observed:{scope:'["3","12","16"]', version:"0", baselineToken:"a".repeat(64)}};
const attempt:FormPublicationCheck = {id:"42", mode:"check", formId:"16", draftVersion:"0", baselineToken:"a".repeat(64),
  status:"checked", requestedAt:"today", findings:{draftVersion:"0", contentHash:"abc", outcome:"pass", findings:[]}};

it("reads without starting and follows an explicit refresh even when focus changes during its POST", async () => {
  // Arrange
  const events = {change:vi.fn(), stale:vi.fn(), denied:vi.fn()};
  const run = new CheckRun(source, events);
  vi.mocked(readEditorCheck).mockResolvedValue(Result.success(attempt));
  const started = Promise.withResolvers<Awaited<ReturnType<typeof startCheck>>>();
  vi.mocked(startCheck).mockReturnValueOnce(started.promise);
  // Act & Assert
  await run.observe(readEditorCheck);
  expect(readEditorCheck).toHaveBeenCalledExactlyOnceWith("16", source.observed);
  expect(startCheck).not.toHaveBeenCalled();
  const refresh = run.begin(true);
  void run.begin(true);
  await run.observe(readEditorCheck);
  started.resolve(Result.success({...attempt, id:"43"}));
  await refresh;
  expect(startCheck).toHaveBeenCalledOnce();
  expect(run.attempt).toBe("43");
  expect(events.change).toHaveBeenLastCalledWith(expect.objectContaining({status:"checked"}));
});

it("clears a previous result and surfaces a stale baseline instead of starting a replacement", async () => {
  // Arrange
  const events = {change:vi.fn(), stale:vi.fn(), denied:vi.fn()};
  const run = new CheckRun(source, events);
  vi.mocked(readEditorCheck).mockResolvedValueOnce(Result.success(attempt))
    .mockResolvedValueOnce(Result.error("Draft changed", undefined, undefined, {statusCode:412}));
  // Act
  await run.observe(readEditorCheck);
  await run.observe(readEditorCheck);
  // Assert
  expect(events.stale).toHaveBeenCalledOnce();
  expect(events.change).toHaveBeenLastCalledWith(expect.objectContaining({status:"failed", findings:[]}));
  expect(startCheck).not.toHaveBeenCalled();
});
