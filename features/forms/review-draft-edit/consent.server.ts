import "server-only";
import { decodeJwt } from "jose";
import { getToken } from "next-auth/jwt";
import type { Session } from "next-auth";
import { Permissions } from "@/features/auth/authorization";
import { z } from "zod";
import { reviewApiBase, reviewGet } from "./read-review.server";
import { createEndatixIdSchema } from "@/lib/utils/type-validators";
import { ENDATIX_AUTH_PROVIDER_ID } from "@/features/auth";
import type { NativeLogin } from "@/features/auth/infrastructure";

export function browserOrigin() {
  try {
    const url = new URL(process.env.AUTH_URL ?? "");
    if (url.protocol === "https:" || (url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))) return url;
  } catch { /* Unconfigured origin cannot authorize a confirmation. */ }
  return null;
}

async function originalLogin(session: Session, cookie: string, origin: URL) {
  if (session.provider !== ENDATIX_AUTH_PROVIDER_ID || session.error || !session.accessToken || !cookie) return null;
  // getToken also accepts Authorization by default. Pass only the Auth.js cookie.
  const jwt = await getToken({ req: { headers: new Headers({ cookie }) }, secret: process.env.AUTH_SECRET,
    secureCookie: origin.protocol === "https:" });
  const login = jwt?.nativeLogin;
  if (!login || jwt.provider !== session.provider || jwt.access_token !== session.accessToken || login.sub !== session.user?.id) return null;
  return currentLogin(login, session.accessToken);
}

function currentLogin(login: NativeLogin, bearer: string) {
  const claims = decodeJwt(bearer);
  if (claims.iss !== login.iss || claims.sub !== login.sub || claims.sid !== login.sid || claims.act !== undefined) return null;
  return { ...login, tid: claims.tid };
}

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
