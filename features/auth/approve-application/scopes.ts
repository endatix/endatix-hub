import { z } from "zod";

// Names the Hub can explain, not scopes to request. Only an issuer interaction
// can supply the actual list for a particular client and resource.
export const consentScope = z.enum([
  "forms:read", "submissions:read", "submissions:write",
  "webhooks:read", "webhooks:test", "webhooks:manage", "offline_access",
]);
export type ConsentScope = z.infer<typeof consentScope>;
export type ProductScope = Exclude<ConsentScope, "offline_access">;
export const requestedScopes = z.array(consentScope).max(consentScope.options.length)
  .refine(scopes => new Set(scopes).size === scopes.length);

export const permissionCopy: Record<ProductScope, { label: string; description: string }> = {
  "forms:read": {
    label: "Read form drafts",
    description: "Read a draft, compare it with its published form, and check the draft. Does not edit or publish.",
  },
  "submissions:read": {
    // ListByFormId uses SubmissionMapper.MapFromDto, so the list itself contains answers and submitter data.
    label: "Read submission answers and submitter information",
    description: "Read submitted answers and counts, plus submission metadata, status and timestamps. When available, see who submitted each response, their identifiers and saved profile information.",
  },
  "submissions:write": {
    label: "Change submission status",
    description: "Change the status of a submission. Does not grant submission read access.",
  },
  "webhooks:read": {
    label: "Inspect webhooks",
    description: "See available events, configured subscriptions and delivery history.",
  },
  "webhooks:test": {
    label: "Send test events",
    description: "Send a test event to a configured destination. Each invocation can send another event.",
  },
  "webhooks:manage": {
    label: "Change event subscriptions",
    description: "Add or remove a form or tenant event subscription. Does not authorize test sends or destination signing.",
  },
};
