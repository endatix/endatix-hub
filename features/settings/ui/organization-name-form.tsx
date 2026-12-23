"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/toast";
import { patchTenantSettingsAction } from "@/features/tenant";
import { Result } from "@/lib/result";
import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";

function useRename(initialName: string) {
  const router = useRouter();
  const [name, setName] = useState(initialName);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const save = () => {
    const newName = name.trim();
    setError(newName ? null : "Enter a name.");
    if (!newName) return;

    startTransition(async () => {
      const result = await patchTenantSettingsAction({ name: newName });
      if (Result.isError(result)) {
        setError(result.message);
        return;
      }
      setName(newName);
      toast.success("Organization name updated");
      router.refresh();
    });
  };
  const change = (value: string) => {
    setName(value);
    setError(null);
  };

  return { name, error, isPending, save, change };
}

export function OrganizationNameForm({
  initialName,
}: Readonly<{ initialName: string }>) {
  const { name, error, isPending, save, change } = useRename(initialName);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    save();
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="space-y-2 rounded-lg border p-4">
        <Label htmlFor="organization-name">Name</Label>
        <Input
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
      <Button type="submit" aria-label="Save name" disabled={isPending}>
        {isPending ? "Saving…" : "Save"}
      </Button>
    </form>
  );
}
