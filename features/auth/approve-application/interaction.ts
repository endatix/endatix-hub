import { z } from "zod";
import { consentScope, requestedScopes, type ConsentScope, type ProductScope } from "./scopes";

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
  requestedScopes,
  expiresAt: z.iso.datetime({ offset: true }),
});
export const interaction = z.discriminatedUnion("flow", [
  common.extend({ flow: z.literal("browser") }).strict(),
  common.extend({ flow: z.literal("device"), userCode }).strict(),
]);
export type Interaction = z.infer<typeof interaction>;
export type Person = { sub: string; tenantId: string; loginIssuer: string; loginSid: string };
export type Display = { view: Interaction; person: Person };
export type Choice = { decision: "allow" | "deny"; renewal: boolean; products?: ProductScope[]; code?: string };
export type ConsentOutcome = { resume: string } | { message: string };

const postedChoice = z.strictObject({
  decision: z.tuple([z.enum(["allow", "deny"])]),
  renewal: z.array(z.literal("yes")).max(1),
  productScope: z.array(consentScope.exclude(["offline_access"])).max(consentScope.options.length - 1),
  code: z.array(z.string()).max(1),
});

export function readChoice(form: FormData): Choice | null {
  // Next adds its own $ACTION_ metadata for progressive form submission.
  for (const name of form.keys()) {
    if (!name.startsWith("$ACTION_") && !Object.hasOwn(postedChoice.shape, name)) return null;
  }
  const data = postedChoice.safeParse({
    decision: form.getAll("decision"), renewal: form.getAll("renewal"),
    productScope: form.getAll("productScope"), code: form.getAll("code"),
  });
  if (!data.success) return null;
  const { decision, renewal, productScope, code } = data.data;
  return { decision: decision[0], renewal: renewal.length === 1, products: productScope, code: code[0] };
}

function validUserCode(view: Interaction, choice: Choice) {
  if (view.flow === "browser") return choice.code === undefined;
  return choice.decision === "deny" || normalizeUserCode(choice.code) === normalizeUserCode(view.userCode);
}

export function approvedScopes(view: Interaction, choice: Choice): ConsentScope[] | null {
  if (!validUserCode(view, choice)) return null;
  const selected: ConsentScope[] = [...(choice.products ?? [])];
  if (choice.renewal) selected.push("offline_access");
  const membership = new Set(selected);
  if (membership.size !== selected.length || selected.some(scope => !view.requestedScopes.includes(scope))) return null;
  if (choice.decision === "deny") return [];
  if (choice.decision !== "allow") return null;
  return view.requestedScopes.filter(scope => membership.has(scope));
}
