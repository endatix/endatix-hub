import { z } from "zod";

export const handle = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const userCode = z.string().regex(/^[A-Z0-9]{4}-?[A-Z0-9]{4}$/);
export function normalizeUserCode(input: unknown) {
  if (typeof input !== "string") return null;
  const text = input.trim();
  if (!/^[a-zA-Z0-9]{4}-?[a-zA-Z0-9]{4}$/.test(text)) return null;
  return text.replace("-", "").toUpperCase();
}

const common = z.object({
  interactionId: handle,
  binding: handle,
  clientId: z.literal("endatix-cli"),
  clientName: z.string().trim().min(1).max(200),
  resource: z.url({ protocol: /^https$/ }).refine(value => {
    const url = new URL(value);
    return !url.username && !url.password && !url.hash && !url.search;
  }),
  requestedScopes: z.array(z.literal("offline_access")).max(1),
  expiresAt: z.iso.datetime({ offset: true }),
});
export const interaction = z.discriminatedUnion("flow", [
  common.extend({ flow: z.literal("browser") }).strict(),
  common.extend({ flow: z.literal("device"), userCode }).strict(),
]);
export type Interaction = z.infer<typeof interaction>;
export type Person = { sub: string; tenantId: string; loginIssuer: string; loginSid: string };
export type Display = { view: Interaction; person: Person };
export type Choice = { decision: "allow" | "deny"; renewal: boolean; code?: string };
export type ConsentOutcome = { resume: string } | { message: string };

export function approvedScopes(view: Interaction, choice: Choice) {
  if (choice.decision === "deny") return [];
  if (choice.decision !== "allow") return null;
  if (view.flow === "device" && normalizeUserCode(choice.code) !== normalizeUserCode(view.userCode)) return null;
  if (!choice.renewal) return [];
  return view.requestedScopes.includes("offline_access") ? ["offline_access"] : null;
}
