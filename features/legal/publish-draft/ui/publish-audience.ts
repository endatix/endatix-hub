import type {
  LegalChange,
  LegalDocumentKind,
} from "@/lib/endatix-api/legal/types";

/** Who a publish reaches. No email is sent about changed Terms yet. */
export function publishAudience(
  kind: LegalDocumentKind,
  change: LegalChange,
  first: boolean,
): string {
  if (kind === "privacy") {
    return "Everyone sees it on the Privacy page. Nobody is asked to accept it.";
  }
  if (first) {
    return "While Terms are required, people who sign up or are invited must agree to them, and admins of existing organizations see a banner. No email is sent.";
  }
  return change === "material"
    ? "People who sign up or are invited agree to the new text. Admins of existing organizations see a banner asking them to accept it. No email is sent."
    : "Nobody is asked again. People who sign up or are invited from now agree to the new text.";
}
