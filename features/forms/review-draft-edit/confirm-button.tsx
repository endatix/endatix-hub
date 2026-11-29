"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Result, type ResultType } from "@/lib/result";

export function ConfirmButton({ confirm }: Readonly<{ confirm: () => Promise<ResultType<string>> }>) {
  const [result, action, pending] = useActionState(async () => confirm(), null);
  const acknowledged = result && Result.isSuccess(result);
  return <form action={action}>
    <Button type="submit" disabled={pending || !!acknowledged}>Confirm this draft edit</Button>
    {result && <p role="status">{Result.isSuccess(result) ? result.value : result.message}</p>}
  </form>;
}
