import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { readHubGuide } from "@/features/hub-guide/read-hub-guide.server";

/** GET: what the Hub remembers about the signed-in person. `null` when there is nothing, or no answer. */
export async function GET() {
  return NextResponse.json((await readHubGuide(await auth())) ?? null, {
    headers: { "Cache-Control": "no-store" },
  });
}
