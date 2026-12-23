import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { readHubGuide } from "@/features/hub-guide/read-hub-guide.server";

/** GET: what the Hub remembers about the signed-in person, or `null` when there is nothing. */
export async function GET() {
  return NextResponse.json(await readHubGuide(await auth()), {
    headers: { "Cache-Control": "no-store" },
  });
}
