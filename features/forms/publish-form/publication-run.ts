import type {
  FormCheckFinding,
  FormPublication,
} from "@/lib/endatix-api/forms/types";

export function isPublicationTerminal(status: FormPublication["status"]) {
  return ["completed", "refused", "failed"].includes(status);
}

export function refreshAfterPublication(view?: FormPublication) {
  return view?.status === "completed" || (view?.status === "failed" && !!(view.committedAt || view.outcome));
}

export function needsReview(findings:FormCheckFinding[], receipt:readonly string[]) {
  return findings.some(f => f.blocking || (f.requiresAck && !receipt.includes(f.key)));
}

const storageKey = (formId: string) => `publication-checks:v2:${formId}`;

function readReviews(key: string): string[] | null {
  try {
    const keys: unknown = JSON.parse(localStorage.getItem(key) ?? "null");
    return Array.isArray(keys) && keys.every(value => typeof value === "string") ? keys : null;
  } catch {
    return null;
  }
}

export function rememberedKeys(formId: string): string[] | null {
  const current = readReviews(storageKey(formId));
  const legacy = readReviews(`publication-checks:${formId}`);
  if (!current && !legacy) return null;
  // Older open tabs can append ambiguous keys even to a marked legacy array.
  const unrelated = legacy?.filter(key => key !== "format:literal-reference-roots:1" && !/^(seen:)?(lint:)?reference\/unknown:/.test(key));
  return persistentReviews([...new Set([...(current ?? []), ...(unrelated ?? [])])]);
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

export function rememberKeys(formId: string, keys: string[], revoked:readonly string[] = []) {
  try {
    const legacyKey = `publication-checks:${formId}`;
    const legacy = readReviews(legacyKey);
    if (legacy && revoked.length) localStorage.setItem(legacyKey,JSON.stringify(legacy.filter(key=>!revoked.includes(key))));
    localStorage.setItem(storageKey(formId), JSON.stringify(persistentReviews(keys)));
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
