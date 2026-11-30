"use server";

import { Result, toResult } from "@/lib/result";
import { draftWriter } from "./draft-writer.server";

async function scopedHead(formId: string, scope: string) {
  const writer = await draftWriter(formId, scope);
  if (!("client" in writer)) return Result.error<never>(writer.message);
  return toResult(await writer.client.get(formId), {
    fallbackMessage: "Could not check the current server version. Your local changes are kept.",
    logMessage: "Could not read the draft during conflict resolution.",
    loggerName: "forms.design",
  });
}

export async function readConflictHead(formId: string, scope: string) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<ReturnType<typeof Result.error<never>>>(resolve => {
    timer = setTimeout(() => resolve(Result.error("Could not check the server version in time. Try again.")), 10000);
  });
  try { return await Promise.race([scopedHead(formId, scope), deadline]); }
  finally { clearTimeout(timer); }
}
