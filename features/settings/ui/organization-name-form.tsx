"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/toast";
import { patchTenantSettingsAction } from "@/features/tenant";
import { Result, toActionFailure } from "@/lib/result";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition, type SubmitEvent } from "react";

/** The name to edit. A rename by someone else shows unless the person has typed something. */
function useNameField(savedName: string) {
  const [name, setName] = useState(savedName);
  const [shownName, setShownName] = useState(savedName);
  if (shownName !== savedName) {
    setShownName(savedName);
    if (name === shownName) setName(savedName);
  }
  return [name, setName] as const;
}

function useRename(savedName: string) {
  const router = useRouter();
  const [name, setName] = useNameField(savedName);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const inputRef = useRef<HTMLInputElement>(null);

  const refuse = (reason: string) => {
    setError(reason);
    inputRef.current?.focus();
  };
  const save = () => {
    if (isPending) return;
    const newName = name.trim();
    if (!newName) return refuse("Enter a name.");

    startTransition(async () => {
      const result = await rename(newName);
      if (Result.isError(result)) return refuse(result.message);
      setName(newName);
      toast.success("Organization name updated");
      router.refresh();
    });
  };
  const change = (value: string) => {
    setName(value);
    setError(null);
  };

  return { name, error, isPending, inputRef, save, change };
}

/** A lost connection rejects the action; said beside the field, it keeps what was typed. */
function rename(name: string) {
  return patchTenantSettingsAction({ name }).catch(
    toActionFailure<void>("The name could not be saved. Try again."),
  );
}

export function OrganizationNameForm({
  initialName,
}: Readonly<{ initialName: string }>) {
  const { name, error, isPending, inputRef, save, change } =
    useRename(initialName);
  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    save();
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="space-y-2 rounded-lg border p-4">
        <Label htmlFor="organization-name">Name</Label>
        <Input
          ref={inputRef}
          id="organization-name"
          value={name}
          onChange={(event) => change(event.target.value)}
          readOnly={isPending}
          aria-invalid={error ? true : undefined}
          aria-describedby="organization-name-hint organization-name-error"
        />
        <p
          id="organization-name-hint"
          className="text-sm text-muted-foreground"
        >
          The web address stays the same.
        </p>
        {error && (
          <p
            id="organization-name-error"
            role="alert"
            className="text-sm text-destructive"
          >
            {error}
          </p>
        )}
      </div>
      {/* Not `disabled` while saving: that would drop the keyboard focus. */}
      <Button
        type="submit"
        aria-label={isPending ? undefined : "Save name"}
        aria-disabled={isPending}
        className="aria-disabled:opacity-50"
      >
        {isPending ? "Saving…" : "Save"}
      </Button>
    </form>
  );
}
