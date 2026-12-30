import { Suspense } from "react";
import { auth } from "@/auth";
import { exitAssumeAction } from "../assume-tenant.action";
import { getAssumedTenantName } from "../get-assumed-tenant-name.server";
import { readAssumeSession } from "../read-assume-session";
import { PlatformSupportLine } from "./platform-support-line";

export async function PlatformSupportLineSlot() {
  const session = await auth();
  const accessToken = session?.accessToken;
  const assumed = accessToken ? readAssumeSession(accessToken) : null;
  if (!accessToken || !assumed) {
    return null;
  }

  return (
    <Suspense fallback={<PlatformSupportLine exitAction={exitAssumeAction} />}>
      <NamedSupportLine accessToken={accessToken} tenantId={assumed.tenantId} />
    </Suspense>
  );
}

async function NamedSupportLine({
  accessToken,
  tenantId,
}: Readonly<{ accessToken: string; tenantId: string }>) {
  return (
    <PlatformSupportLine
      tenantName={await getAssumedTenantName(accessToken, tenantId)}
      exitAction={exitAssumeAction}
    />
  );
}
