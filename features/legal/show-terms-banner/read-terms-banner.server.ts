import "server-only";
import { decodeJwt } from "jose";
import { EndatixApi } from "@/lib/endatix-api";
import { termsAcceptanceEnabled } from "@/lib/feature-flags/flags";

export interface TermsBanner {
  /** The Terms version the banner shows; the notice and the acceptance name it. */
  number: number;
  effectiveAt: string;
  /** The token's tenant, or empty when it names none. */
  tenantId: string;
}

/**
 * The banner a tenant Admin sees while a material Terms version is pending.
 * A minor change, a member who cannot accept, or a failed read shows nothing:
 * soft Terms never block, so the banner fails quiet.
 */
export async function readTermsBanner(
  accessToken: string,
): Promise<TermsBanner | null> {
  if (!(await termsAcceptanceEnabled())) return null;
  const standing = await new EndatixApi(accessToken).legal.getStanding();
  if (!standing.success) return null;
  const { pending, canAccept, current } = standing.data;
  if (pending !== "material" || !canAccept || !current) return null;
  return {
    number: current.number,
    effectiveAt: current.effectiveAt,
    tenantId: tenantOf(accessToken),
  };
}

function tenantOf(accessToken: string): string {
  try {
    const { tid } = decodeJwt<{ tid?: string }>(accessToken);
    return tid ? String(tid) : "";
  } catch {
    return "";
  }
}
