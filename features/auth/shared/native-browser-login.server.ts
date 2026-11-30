import "server-only";
import { decodeJwt } from "jose";
import { getToken } from "next-auth/jwt";
import type { Session } from "next-auth";
import { ENDATIX_AUTH_PROVIDER_ID, type NativeLogin } from "../infrastructure";

export function browserOrigin() {
  try {
    const url = new URL(process.env.AUTH_URL ?? "");
    if (url.protocol === "https:" || (url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))) return url;
  } catch { /* Unconfigured origin cannot authorize a confirmation. */ }
  return null;
}

export async function originalLogin(session: Session, cookie: string, origin: URL) {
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
