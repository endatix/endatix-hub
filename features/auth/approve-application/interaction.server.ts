import "server-only";
import { z } from "zod";
import { Result, type ResultType } from "@/lib/result";
import { approvedScopes, handle, normalizeUserCode, type Choice, type Display } from "./interaction";
import { currentPerson, issuerEndpoint, issuerRequest, readInteraction, sameOrigin } from "./issuer.server";
import { oauthPairing, signDecision } from "./pairing.server";
import { isDeepStrictEqual } from "node:util";

export async function inspect(id: string): Promise<Display | null> {
  try {
    if (!handle.safeParse(id).success || !await oauthPairing()) return null;
    const current = await currentPerson();
    if (!current) return null;
    const view = await readInteraction(id, current.bearer);
    return view && { view, person: current.person };
  } catch { return null; }
}

export async function lookupDevice(input: unknown) {
  try {
    const userCode = normalizeUserCode(input);
    if (!userCode || !await sameOrigin() || !await oauthPairing()) return null;
    const current = await currentPerson();
    if (!current) return null;
    const reply = await issuerRequest("oauth/device/inspect", current.bearer, { body: { userCode } });
    const parsed = z.object({ interactionId: handle }).strict().safeParse(reply);
    if (!parsed.success) return null;
    const view = await readInteraction(parsed.data.interactionId, current.bearer);
    return view?.flow === "device" && normalizeUserCode(view.userCode) === userCode ? view.interactionId : null;
  } catch { return null; }
}

type DecisionReceipt = { resume?: ReturnType<typeof issuerEndpoint> };
const denied = () => Result.error<DecisionReceipt>("This sign-in request cannot be confirmed. Check your account or start a new request.");
const unknown = () => Result.error<DecisionReceipt>("The decision could not be verified. Check the application before starting again.");

function receipt(value: unknown, display: Display, decision: Choice["decision"]): ResultType<DecisionReceipt> {
  const { interactionId, binding, flow } = display.view;
  const base = z.object({ interactionId: z.literal(interactionId), binding: z.literal(binding), decision: z.literal(decision), flow: z.literal(flow) });
  if (flow === "device") return base.strict().safeParse(value).success ? Result.success({}) : unknown();
  const parsed = base.extend({ resumeHandle: handle }).strict().safeParse(value);
  return parsed.success ? Result.success({ resume: issuerEndpoint(`oauth/resume/${parsed.data.resumeHandle}`) }) : unknown();
}

async function postDecision(display: Display, bearer: string, signed: { decision: Choice["decision"]; approvedScopes: string[]; assertion: string }) {
  const { interactionId, binding } = display.view;
  try {
    const { decision, approvedScopes, assertion } = signed;
    const reply = await issuerRequest(`oauth/interactions/${interactionId}/decision`, bearer, {
      body: { binding, decision, approvedScopes }, assertion,
    });
    return receipt(reply, display, decision);
  } catch { return unknown(); }
}

export async function decide(display: Display, choice: Choice) {
  try {
    if (!await sameOrigin()) return denied();
    const current = await currentPerson();
    if (!current || !isDeepStrictEqual(current.person, display.person)) return denied();
    const view = await readInteraction(display.view.interactionId, current.bearer);
    if (!view || !isDeepStrictEqual(view, display.view)) return denied();
    const scopes = approvedScopes(view, choice);
    const pairing = await oauthPairing();
    if (!scopes || !pairing) return denied();
    const decision = choice.decision;
    const assertion = await signDecision({ ...current, view, decision, approvedScopes: scopes }, pairing);
    return postDecision(display, current.bearer, { decision, approvedScopes: scopes, assertion });
  } catch { return denied(); }
}
