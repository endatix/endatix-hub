import "server-only";
import { decodeJwt } from "jose";
import { getToken } from "next-auth/jwt";
import type { Session } from "next-auth";
import { authorization, Permissions } from "@/features/auth/authorization";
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

async function authorizedTenant(session: Session) {
  const access = await authorization(session);
  const rights = await access.checkAllPermissions([Permissions.Access.Hub, Permissions.Forms.View, Permissions.Forms.Edit]);
  if (!rights.success) return null;
  const data = await access.getAuthorizationData();
  return data.success ? data.data : null;
}

export async function reviewer(session: Session | null, request: Headers) {
  const origin = browserOrigin();
  if (!origin || !session || request.has("authorization")) return null;
  try {
    const login = await originalLogin(session, request.get("cookie") ?? "", origin);
    if (!login) return null;
    const account = await authorizedTenant(session);
    if (!account || account.userId !== login.sub || account.tenantId !== login.tid) return null;
    return { sub: login.sub, tenantId: account.tenantId, loginIssuer: login.iss, loginSid: login.sid };
  } catch { return null; }
}

export type ConfirmTarget = {
  formId: string; reviewId: string; baseVersion: string; binding: string; expiresAt: string;
  openedBy: NonNullable<Awaited<ReturnType<typeof reviewer>>>;
};
