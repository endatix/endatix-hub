import type { DraftObservation } from "@/lib/endatix-api/forms/draft-observation";
import type { FormPublication } from "@/lib/endatix-api/forms/publication-types";
import { withBasePath } from "@/lib/hosting";
import type { DesignerOwner } from "../edit-draft/designer-access.server";
import { ownerHeaders } from "../edit-draft/owner-headers";
import { MAX_UNKNOWN_READS, pause, POLL_MS } from "./publish-draft";

type CheckRequest = {
  owner: DesignerOwner;
  draft: DraftObservation;
  /** Checks a draft again that was checked before. */
  refresh?: boolean;
  signal: AbortSignal;
};

/** `undefined`: the read failed and says nothing. `null`: the server refused, and will again. */
async function requestRun(
  url: string,
  init: RequestInit,
): Promise<FormPublication | null | undefined> {
  try {
    const response = await fetch(url, init);
    if (response.ok) return await response.json();
    const { status } = response;
    return status >= 400 && status < 500 && status !== 429 ? null : undefined;
  } catch {
    return undefined;
  }
}

/** Checks one saved draft for publishing and waits for the end; `undefined` when that says nothing. */
export async function checkDraft(
  request: CheckRequest,
): Promise<FormPublication | undefined> {
  const { owner, draft, refresh, signal } = request;
  const url = withBasePath(`/api/hub/v0/forms/${owner.formId}/check-run`);
  const headers = ownerHeaders(owner);
  const { version, baselineToken } = draft;
  let run = await requestRun(url, {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({ version, baselineToken, refresh }),
    signal,
  });
  // The same draft gets its earlier run, also one that broke off.
  if (run?.status === "failed" && !refresh)
    return checkDraft({ ...request, refresh: true });
  let unknown = 0;
  while (run && !run.completedAt && unknown < MAX_UNKNOWN_READS) {
    await pause(POLL_MS, signal);
    if (signal.aborted) return undefined;
    const read = await requestRun(`${url}?id=${run.id}`, { headers, signal });
    if (read === null) return undefined;
    unknown = read ? 0 : unknown + 1;
    run = read ?? run;
  }
  return run?.completedAt && run.status !== "failed" ? run : undefined;
}
