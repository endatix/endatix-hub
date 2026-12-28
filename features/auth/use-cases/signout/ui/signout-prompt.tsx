"use client";

import { useEffect, useState, useTransition } from "react";
import GoBackButton from "@/components/layout-ui/navigation/go-back-button";
import { Button } from "@/components/ui/button";
import { useTrackEvent } from "@/features/analytics/posthog";
import { logoutAction } from "@/features/auth/use-cases/signout/signout.action";
import {
  canKeepCopies,
  deleteCopiesOf,
  unsavedFormsOf,
  type UnsavedForm,
} from "@/lib/survey-features/draft-autosave/draft-copies";
import { inTime } from "@/lib/utils/in-time";

/** A browser whose storage hangs must not keep anyone signed in. */
const LOOKED_UP_WITHIN_MS = 3_000;

type SignoutPromptProps = {
  /** Whose edits this browser may have; only these are deleted. */
  userIds: string[];
};

/** The forms with edits that signing out would lose; `undefined` until this browser has been asked. */
function useUnsavedForms(userIds: string[]) {
  const [forms, setForms] = useState<UnsavedForm[]>();
  const [ids] = useState(userIds);
  useEffect(() => {
    const read = canKeepCopies()
      ? unsavedFormsOf(ids).catch(() => [])
      : Promise.resolve([]);
    void inTime(read, LOOKED_UP_WITHIN_MS, []).then(setForms);
  }, [ids]);
  return forms;
}

/** Before the sign-out itself, which can lead to another website. */
async function forgetEdits(userIds: string[]) {
  if (canKeepCopies()) await deleteCopiesOf(userIds);
}

function UnsavedForms({ forms }: Readonly<{ forms: UnsavedForm[] }>) {
  return (
    <div className="max-w-sm text-sm">
      <p>
        Your last edits to these forms were not saved. Signing out deletes them
        from this browser.
      </p>
      <ul className="mt-2 max-h-40 overflow-y-auto font-medium break-words">
        {forms.map(({ formId, name }) => (
          <li key={formId}>{name}</li>
        ))}
      </ul>
    </div>
  );
}

/** Asks before signing out, and names the forms whose edits would be lost. */
export function SignoutPrompt({ userIds }: Readonly<SignoutPromptProps>) {
  const [isPending, startTransition] = useTransition();
  const { trackEvent, trackException } = useTrackEvent();
  const unsaved = useUnsavedForms(userIds);

  const handleLogout = () => {
    startTransition(async () => {
      await forgetEdits(userIds).catch((error) =>
        trackException(error, { operation: "auth_logout_forget_edits" }),
      );
      try {
        await logoutAction();
        // Track successful logout
        trackEvent("auth_logout", {
          success: true,
          timestamp: new Date().toISOString(),
        });
      } catch (error) {
        console.error("Failed to logout:", error);
        trackException(error, {
          operation: "auth_logout",
          timestamp: new Date().toISOString(),
        });
      }
    });
  };

  if (isPending) return <div>Logging out...</div>;

  const hasUnsaved = !!unsaved?.length;
  return (
    <div className="flex flex-col items-center gap-6">
      {hasUnsaved && <UnsavedForms forms={unsaved} />}
      <div className="flex items-center justify-center gap-2 whitespace-nowrap">
        <Button
          className="cursor-pointer"
          disabled={!unsaved}
          onClick={handleLogout}
        >
          Sign out
        </Button>
        <GoBackButton
          variant="outline"
          text={hasUnsaved ? "Stay signed in" : "Cancel"}
        />
      </div>
    </div>
  );
}
