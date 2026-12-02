import CopyToClipboard from "@/components/copy-to-clipboard";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog";
import type { SecretReceipt } from "./types";

type Props = { receipt: SecretReceipt; close: () => void };

function CopySigningSecret({ secret }: Readonly<{ secret: string }>) {
  return (
    <div className="flex items-center gap-2 rounded-md bg-muted p-3">
      <code className="break-all">{secret}</code>
      <CopyToClipboard copyValue={secret} layout="inline" confirmation="inline" />
    </div>
  );
}

function PreviousSecretExpiry({ until }: Readonly<{ until: string | null }>) {
  if (!until) return null;
  return (
    <p className="text-sm text-muted-foreground">
      The previous secret stays valid until{" "}
      <time dateTime={until}>{new Date(until).toLocaleString()}</time>, so your receiver can switch over.
    </p>
  );
}

export function SigningSecretDialog({ receipt, close }: Readonly<Props>) {
  return (
    <Dialog open>
      <DialogContent showCloseButton={false}>
        <DialogTitle>Signing secret</DialogTitle>
        <DialogDescription>
          Copy it now. You won’t see it again; afterwards only its hint is
          available.
        </DialogDescription>
        <CopySigningSecret secret={receipt.secret} />
        <PreviousSecretExpiry until={receipt.previousValidUntil} />
        <DialogFooter>
          <Button onClick={close}>I have stored it</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
