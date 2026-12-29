import type { DraftObservation } from "@/lib/endatix-api/forms/draft-observation";
import type { FormPublication } from "@/lib/endatix-api/forms/publication-types";
import { withBasePath } from "@/lib/hosting";
import type { DesignerOwner } from "../edit-draft/designer-access.server";
import { ownerHeaders } from "../edit-draft/owner-headers";
import { MAX_UNKNOWN_READS, pause, POLL_MS } from "./publish-draft";

type CheckRequest = {
  owner: DesignerOwner;
  draft: DraftObservation;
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

/** Reads the run until it ends; `undefined` when the reads say no more or the caller has left. */
async function followRun(
  url: string,
  started: FormPublication | null | undefined,
  init: { headers: HeadersInit; signal: AbortSignal },
): Promise<FormPublication | undefined> {
  let run = started;
  let unknown = 0;
  while (run && !run.completedAt && unknown < MAX_UNKNOWN_READS) {
    await pause(POLL_MS, init.signal);
    if (init.signal.aborted) return undefined;
    const read = await requestRun(`${url}?id=${run.id}`, init);
    if (read === null) return undefined;
    unknown = read ? 0 : unknown + 1;
    run = read ?? run;
  }
  return run?.completedAt ? run : undefined;
}

/**
 * Checks one saved draft for publishing and waits for the end; `undefined` when that says nothing. Asks for a
 * new run, unless one is still going: the live form may have changed since the last one.
 */
export async function checkDraft(
  request: CheckRequest,
): Promise<FormPublication | undefined> {
  const { owner, draft, signal } = request;
  const url = withBasePath(`/api/hub/v0/forms/${owner.formId}/check-run`);
  const headers = ownerHeaders(owner);
  const { version, baselineToken } = draft;
  const started = await requestRun(url, {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({ version, baselineToken, refresh: true }),
    signal,
  });
  const run = await followRun(url, started, { headers, signal });
  return run?.status === "failed" ? undefined : run;
}
