import "server-only";
import { auth } from "@/auth";
import { headers } from "next/headers";
import { getEdatixApiUrl } from "@/lib/endatix-api/endatix-api";
import { browserOrigin, originalLogin } from "../shared/native-browser-login.server";
import { createEndatixIdSchema } from "@/lib/utils/type-validators";
import { z } from "zod";
import { handle, interaction } from "./interaction";

export function issuerEndpoint(path: string) {
  const base = new URL(getEdatixApiUrl());
  if (base.protocol !== "https:" || base.username || base.password || base.search || base.hash) {
    throw new Error("Invalid OAuth API configuration.");
  }
  return `https://${base.host}${base.pathname.replace(/\/$/, "")}/${path}` as const;
}

export async function issuerRequest(path: string, bearer: string, post?: { body: unknown; assertion?: string }) {
  const requestHeaders = new Headers({ Authorization: `Bearer ${bearer}`, Accept: "application/json" });
  if (post) requestHeaders.set("Content-Type", "application/json");
  if (post?.assertion) requestHeaders.set("endatix-oauth-consent", post.assertion);
  const response = await fetch(issuerEndpoint(path), {
    method: post ? "POST" : "GET", body: post && JSON.stringify(post.body), headers: requestHeaders,
    credentials: "omit", redirect: "error", cache: "no-store",
  });
  return response.status === 200 ? response.json() as Promise<unknown> : null;
}

const accountId = createEndatixIdSchema("account identifier");
const accountSchema = z.object({
  userId: accountId, localUserId: accountId, tenantId: accountId,
  expiresAt: z.iso.datetime({ offset: true }).refine(date => Date.parse(date) > Date.now()),
});
export async function currentPerson() {
  const [session, request] = await Promise.all([auth(), headers()]);
  const origin = browserOrigin();
  if (!origin || !session?.accessToken || request.has("authorization")) return null;
  const login = await originalLogin(session, request.get("cookie") ?? "", origin);
  if (!login) return null;
  const account = accountSchema.safeParse(await issuerRequest("auth/me", session.accessToken));
  if (!account.success || account.data.userId !== login.sub || account.data.localUserId !== login.sub ||
    account.data.tenantId !== login.tid) return null;
  return { bearer: session.accessToken, person: {
    sub: login.sub, loginIssuer: login.iss, loginSid: login.sid, tenantId: account.data.tenantId,
  } };
}

export async function sameOrigin() {
  const origin = browserOrigin();
  return !!origin && (await headers()).get("origin") === origin.origin;
}

export async function readInteraction(id: string, bearer: string) {
  if (!handle.safeParse(id).success) return null;
  const parsed = interaction.safeParse(await issuerRequest(`oauth/interactions/${id}`, bearer));
  if (!parsed.success || parsed.data.interactionId !== id || Date.parse(parsed.data.expiresAt) <= Date.now()) return null;
  return parsed.data;
}
