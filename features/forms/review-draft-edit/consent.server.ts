import "server-only";
import type { Session } from "next-auth";
import { Permissions } from "@/features/auth/authorization";
import { z } from "zod";
import { reviewApiBase, reviewGet } from "./read-review.server";
import { createEndatixIdSchema } from "@/lib/utils/type-validators";
import { browserOrigin, originalLogin } from "@/features/auth/server";

export { browserOrigin };

const required = [Permissions.Access.Hub, Permissions.Forms.View, Permissions.Forms.Edit];
const nativeId = z.string().regex(/^[1-9]\d{0,18}$/).pipe(createEndatixIdSchema("reviewer ID"));
const reviewerAccount = z.object({
  userId: nativeId,
  localUserId: nativeId,
  tenantId: nativeId,
  permissions: z.array(z.string()),
  isAdmin: z.boolean(),
  expiresAt: z.iso.datetime({ offset: true }),
}).refine(data => data.userId === data.localUserId)
  .refine(data => Date.parse(data.expiresAt) > Date.now())
  .refine(data => data.isAdmin || required.every(permission => data.permissions.includes(permission)));

async function authorizedTenant(bearer: string) {
  // A display guard can be cached. Signing must use one current API response
  // for identity, tenant and all grants, using the same bearer as confirmation.
  const response = await reviewGet(`${reviewApiBase()}/auth/me`, bearer);
  if (!response.ok) return null;
  const account = reviewerAccount.safeParse(await response.json());
  return account.success ? account.data : null;
}

export async function reviewer(session: Session | null, request: Headers) {
  const origin = browserOrigin();
  if (!origin || !session?.accessToken || request.has("authorization")) return null;
  try {
    const login = await originalLogin(session, request.get("cookie") ?? "", origin);
    if (!login) return null;
    const account = await authorizedTenant(session.accessToken);
    if (!account || account.userId !== login.sub || account.tenantId !== login.tid) return null;
    return { sub: login.sub, tenantId: account.tenantId, loginIssuer: login.iss, loginSid: login.sid };
  } catch { return null; }
}

export type ConfirmTarget = {
  formId: string; reviewId: string; baseVersion: string; binding: string; expiresAt: string;
  openedBy: NonNullable<Awaited<ReturnType<typeof reviewer>>>;
};
