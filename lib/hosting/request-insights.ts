import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";

type ExperimentalConfig = NonNullable<NextConfig["experimental"]>;

/**
 * Next.js Request Insights for `next dev` only: where a slow App Router request spends its
 * time, in the Dev Tools panel, the `next experimental-request-insights` CLI and the MCP
 * `get_request_insights` tool. Other phases get no key, so `next build` and `next start`
 * resolve the same config as before.
 */
export function resolveRequestInsights(
  phase: string,
): Pick<ExperimentalConfig, "requestInsights"> {
  return phase === PHASE_DEVELOPMENT_SERVER ? { requestInsights: true } : {};
}
