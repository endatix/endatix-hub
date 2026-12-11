import { NextResponse } from "next/server";

/**
 * Liveness and readiness probe. Answers without the session or the Endatix API,
 * so an API outage does not take every Hub instance out of rotation.
 */
export function GET() {
  return NextResponse.json(
    { status: "ok" },
    { headers: { "cache-control": "no-store" } },
  );
}
