import type {
  FormCheckFinding,
  FormPublication,
} from "@/lib/endatix-api/forms/types";
import type { DraftObservation } from "@/lib/endatix-api/forms/draft-observation";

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
  return `publication-checks:v3:${JSON.stringify([scope,head.version,head.baselineToken ?? null])}`;
}

export function rememberedKeys(key: string): string[] | null {
  try {
    const keys: unknown = JSON.parse(localStorage.getItem(key) ?? "null");
    return Array.isArray(keys) && keys.every(value => typeof value === "string") ? persistentReviews(keys) : null;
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

export function rememberKeys(key: string, keys: string[]) {
  try {
    localStorage.setItem(key, JSON.stringify(persistentReviews(keys)));
  } catch {
    // Storage may be disabled; the current review still applies to this request.
  }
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
