import type {
  FormCheckFinding,
  FormPublication,
} from "@/lib/endatix-api/forms/types";
import type { DraftObservation } from "@/lib/endatix-api/forms/draft-observation";
import { canonicalSurvey } from "@endatix/survey-journal/hash";
import { v5 as contentId } from "uuid";

export function isPublicationTerminal(status: FormPublication["status"]) {
  return ["completed", "refused", "failed"].includes(status);
}

export function refreshAfterPublication(view?: FormPublication) {
  return view?.status === "completed" || (view?.status === "failed" && !!(view.committedAt || view.outcome));
}

export function needsReview(findings:FormCheckFinding[], receipt:readonly string[]) {
  return findings.some(f => f.blocking || (f.requiresAck && !receipt.includes(f.key)));
}

export function reviewStorageKey(scope:string, head:DraftObservation) {
  return `publication-checks:v5:${JSON.stringify([scope,head.version,head.baselineToken ?? null])}:`;
}

export function rememberedKeys(key: string): string[] | null {
  try {
    const keys=Object.keys(localStorage)
      .filter(entry => entry.startsWith(key))
      .map(entry => JSON.parse(entry.slice(key.length))[0]).filter(id=>typeof id==="string");
    return persistentReviews([...new Set<string>(keys)]);
  } catch {
    return null;
  }
}

export function persistentReviews(keys:readonly string[]) {
  return keys.filter(key => !key.startsWith("export/check-incomplete:"));
}

export function acknowledgedFindings(remembered: string[], findings: FormCheckFinding[]) {
  const required = new Set(findings.filter(f => f.requiresAck && !f.blocking).map(f => f.key));
  return remembered.filter(key => {
    if (key.startsWith("seen:") || key.startsWith("lint:reference/unknown:")) return false;
    return required.has(key);
  });
}

export function findingIdentity(finding: FormCheckFinding) {
  // The group's membership can grow independently. Consent describes this member only.
  const {group,...member} = finding;
  return contentId(canonicalSurvey(JSON.stringify({...member, group:group && [group.key,group.title]})),contentId.URL);
}

export function clearReviews(key:string) {
  try {
    for (const entry of Object.keys(localStorage).filter(entry=>entry.startsWith(key))) localStorage.removeItem(entry);
  } catch { /* A returned review also starts with empty in-memory consent. */ }
}

export function mergeFindings(...groups: FormCheckFinding[][]) {
  const unique = new Map<string, FormCheckFinding>();
  for (const finding of groups.flat()) {
    const prior = unique.get(finding.key);
    if (!prior || finding.blocking || (!prior.blocking && (finding.origin === "server" || prior.origin !== "server"))) {
      unique.set(finding.key, finding);
    }
  }
  return [...unique.values()];
}
