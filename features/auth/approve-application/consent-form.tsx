"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Result, type ResultType } from "@/lib/result";
import { normalizeUserCode, type ConsentOutcome } from "./interaction";

type Submit<T = string> = (form: FormData) => Promise<ResultType<T>>;
function useSubmission(submit: Submit) {
  return useActionState((_previous: ResultType<string> | null, form: FormData) => submit(form), null);
}

export function DeviceLookup({ submit }: Readonly<{ submit: Submit }>) {
  const [result, action, pending] = useSubmission(submit);
  return <form action={action} className="space-y-4">
    <label>Code shown on your device
      <Input name="code" required maxLength={9} autoComplete="off" spellCheck={false} />
    </label>
    <Button disabled={pending}>Review sign-in request</Button>
    {result && Result.isError(result) && <p role="status">{result.message}</p>}
  </form>;
}

function DeviceComparison({ userCode, code, setCode }: Readonly<{
  userCode: string; code: string; setCode: (code: string) => void;
}>) {
  return <div>
    <p>Check that your device shows <strong>{userCode}</strong>. Deny the request if it does not.</p>
    <label>Enter the matching code to allow access
      <Input name="code" maxLength={9} autoComplete="off" spellCheck={false} value={code}
        onChange={event => setCode(event.target.value)} />
    </label>
  </div>;
}

function useConsentSubmission(submit: Submit<ConsentOutcome>) {
  return useSubmission(async form => {
    const response = await submit(form);
    if (Result.isError(response)) return response;
    if ("message" in response.value) return Result.success(response.value.message);
    window.location.assign(response.value.resume);
    return Result.success("Returning to the application.");
  });
}

export function ConsentForm({ submit, renewal, userCode }: Readonly<{
  submit: Submit<ConsentOutcome>; renewal: boolean; userCode?: string;
}>) {
  const [result, action, pending] = useConsentSubmission(submit);
  const [code, setCode] = useState("");
  const matches = !userCode || normalizeUserCode(code) === normalizeUserCode(userCode);
  if (result) return <p role="status">{Result.isSuccess(result) ? result.value : result.message}</p>;
  return <form action={action} className="space-y-4">
    {userCode && <DeviceComparison userCode={userCode} code={code} setCode={setCode} />}
    {renewal && <label className="flex items-center gap-2">
      <input type="checkbox" name="renewal" value="yes" />
      Allow this application to renew access when I am not present (offline_access).
    </label>}
    <div className="flex gap-3">
      <Button variant="outline" name="decision" value="deny" formNoValidate disabled={pending}>Deny</Button>
      <Button name="decision" value="allow" disabled={pending || !matches}>Allow</Button>
    </div>
  </form>;
}
