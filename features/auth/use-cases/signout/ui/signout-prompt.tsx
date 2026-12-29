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
  /** Whether these are surely all of the person's ids. */
  isConfirmed: boolean;
};

const CLEAR_IT =
  "If other people use it, clear its site data after you sign out.";
const NOT_CHECKED = `Could not check whether this browser still has edits of yours that were not saved. ${CLEAR_IT}`;
const NOT_DELETED = `Could not delete your unsaved edits from this browser. ${CLEAR_IT}`;

/** The forms with edits that signing out would lose; `undefined` until this browser answered, `null` when it did not. */
function useUnsavedForms(userIds: string[]) {
  const [forms, setForms] = useState<UnsavedForm[] | null>();
  const [ids] = useState(userIds);
  useEffect(() => {
    const read = canKeepCopies()
      ? unsavedFormsOf(ids).catch(() => null)
      : Promise.resolve([]);
    void inTime(read, LOOKED_UP_WITHIN_MS, null).then(setForms);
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
export function SignoutPrompt({
  userIds,
  isConfirmed,
}: Readonly<SignoutPromptProps>) {
  const [isNotDeleted, setIsNotDeleted] = useState(false);
  const [isPending, startTransition] = useTransition();
  const { trackEvent, trackException } = useTrackEvent();
  const unsaved = useUnsavedForms(userIds);

  const handleLogout = () => {
    startTransition(async () => {
      try {
        await forgetEdits(userIds);
      } catch (error) {
        trackException(error, { operation: "auth_logout_forget_edits" });
        // Told once; the next click signs out anyway.
        if (!isNotDeleted) return setIsNotDeleted(true);
      }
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
  const isUnknown = !isConfirmed || unsaved === null;
  const problem = isNotDeleted ? NOT_DELETED : isUnknown && NOT_CHECKED;
  return (
    <div className="flex flex-col items-center gap-6">
      {hasUnsaved && <UnsavedForms forms={unsaved} />}
      {problem && (
        <p role="alert" className="max-w-sm text-sm text-destructive">
          {problem}
        </p>
      )}
      <div className="flex items-center justify-center gap-2 whitespace-nowrap">
        <Button
          className="cursor-pointer"
          disabled={unsaved === undefined}
          onClick={handleLogout}
        >
          {isNotDeleted ? "Sign out anyway" : "Sign out"}
        </Button>
        <GoBackButton
          variant="outline"
          text={hasUnsaved ? "Stay signed in" : "Cancel"}
        />
      </div>
    </div>
  );
}
