import { redirect } from "next/navigation";
import { Result, type ResultType } from "@/lib/result";
import { auth } from "@/auth";
import { RETURN_URL_PARAM, SIGNIN_PATH } from "../infrastructure/auth-constants";
import { ConsentForm, DeviceLookup } from "./consent-form";
import { decide, inspect, lookupDevice } from "./interaction.server";
import { handle, readChoice, type ConsentOutcome, type Display } from "./interaction";

async function requireLogin(path: string) {
  const session = await auth();
  if (!session?.user || session.error) redirect(`${SIGNIN_PATH}?${RETURN_URL_PARAM}=${encodeURIComponent(path)}`);
}

async function recordChoice(display: Display, form: FormData): Promise<ResultType<ConsentOutcome>> {
  const choice = readChoice(form);
  if (!choice) return Result.error("Choose Allow or Deny using the displayed permissions.");
  const result = await decide(display, choice);
  if (Result.isError(result)) return result;
  // A server-action redirect to a same-host URL can fetch it on the server.
  // Only the browser may spend the validated handle with its correlation cookie.
  if (result.value.resume) return Result.success({ resume: result.value.resume });
  const outcome = choice.decision === "allow" ? "approved" : "denied";
  return Result.success({ message: `Device sign-in ${outcome}. Return to your application.` });
}

export async function ReviewApplication({ id }: Readonly<{ id: string }>) {
  if (!handle.safeParse(id).success) return <Unavailable />;
  await requireLogin(`/oauth/consent/${id}`);
  const display = await inspect(id);
  if (!display) return <Unavailable />;
  async function submit(form: FormData) {
    "use server";
    return recordChoice(display!, form);
  }
  const { view } = display;
  const userCode = view.flow === "device" ? view.userCode : undefined;
  return <>
    <h1 className="text-2xl font-semibold">Sign in to {view.clientName}?</h1>
    <p>Application ID: <code>{view.clientId}</code></p>
    <p>Resource: <code className="break-all">{view.resource}</code></p>
    <p>Allow lets this application look up your account and organization. With no boxes checked, that is all it can do.</p>
    <ConsentForm key={view.binding} submit={submit} requestedScopes={view.requestedScopes} userCode={userCode} />
  </>;
}

function Unavailable() {
  return <><h1>Sign-in request unavailable</h1><p>Check your native account or start a new request in the application.</p></>;
}

async function findDevice(form: FormData): Promise<ResultType<string>> {
  "use server";
  const id = await lookupDevice(form.get("code"));
  if (!id) return Result.error("No available sign-in request matches this code and account.");
  redirect(`/oauth/consent/${id}`);
}

export async function VerifyDevice() {
  await requireLogin("/device");
  return <>
    <h1 className="text-2xl font-semibold">Verify a device sign-in</h1>
    <p>Enter the code from the application you started. You can review the request before deciding.</p>
    <DeviceLookup submit={findDevice} />
  </>;
}
