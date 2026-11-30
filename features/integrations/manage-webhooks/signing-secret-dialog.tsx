import CopyToClipboard from "@/components/copy-to-clipboard";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog";

type Props = { secret: string; close: () => void };

function CopySigningSecret({ secret }: Pick<Props, "secret">) {
  return (
    <div className="flex items-center gap-2 rounded-md bg-muted p-3">
      <code className="break-all">{secret}</code>
      <CopyToClipboard copyValue={secret} layout="inline" confirmation="inline" />
    </div>
  );
}

export function SigningSecretDialog({ secret, close }: Readonly<Props>) {
  return (
    <Dialog open>
      <DialogContent showCloseButton={false}>
        <DialogTitle>Signing secret</DialogTitle>
        <DialogDescription>
          Copy it now. You won’t see it again; afterwards only its hint is
          available.
        </DialogDescription>
        <CopySigningSecret secret={secret} />
        <DialogFooter>
          <Button onClick={close}>I have stored it</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
