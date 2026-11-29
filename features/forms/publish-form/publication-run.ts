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
  return `publication-checks:v4:${JSON.stringify([scope,head.version,head.baselineToken ?? null])}:`;
}

export function rememberedKeys(key: string): string[] | null {
  try {
    return persistentReviews(Object.keys(localStorage)
      .filter(entry => entry.startsWith(key))
      .map(entry => entry.slice(key.length)));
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

export function recordReview(key:string, findings:readonly FormCheckFinding[], checked:boolean) {
  try {
    findings.filter(f=>!f.key.startsWith("export/check-incomplete:")).forEach(finding=>{
      const entry=key+finding.key;
      if (checked) localStorage.setItem(entry,findingIdentity(finding));
      else localStorage.removeItem(entry);
    });
    return true;
  } catch {
    return false;
  }
}

export function confirmedReviews(key:string, reviewed:readonly string[], findings:readonly FormCheckFinding[]) {
  const current = new Map(findings.map(f=>[f.key,f]));
  try {
    return reviewed.filter(id=>{
      const stored = localStorage.getItem(key+id);
      const finding = current.get(id);
      return stored !== null && (!finding || stored===findingIdentity(finding));
    });
  } catch { return []; }
}

export function clearReviews(key:string) {
  try {
    for (const id of rememberedKeys(key) ?? []) localStorage.removeItem(key+id);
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
