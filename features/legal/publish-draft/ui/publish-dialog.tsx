"use client";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { LegalDocumentKind } from "@/lib/endatix-api/legal/types";
import type { DraftWriter } from "../../shared/draft-writer";
import { LEGAL_DOCUMENT_NAMES } from "../../shared/legal-document-kind";
import { PublicationForm } from "./publication-form";
import { usePublication, type Publication } from "./use-publication";

function Notice({ children }: Readonly<{ children: string | undefined }>) {
  if (!children) return null;
  return (
    <Alert>
      <AlertDescription>{children}</AlertDescription>
    </Alert>
  );
}

const busy = (publication: Publication) =>
  "busy" in publication && Boolean(publication.busy);

export function PublishDialog({
  kind,
  draft,
  onClose,
}: Readonly<{
  kind: LegalDocumentKind;
  draft: DraftWriter;
  onClose: () => void;
}>) {
  const { publication, publish, check } = usePublication(kind, draft, onClose);
  const close = () => {
    if (!busy(publication)) onClose();
  };
  return (
    <Dialog open onOpenChange={(open) => !open && close()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Publish {LEGAL_DOCUMENT_NAMES[kind]}</DialogTitle>
          <DialogDescription>
            A published version cannot be changed or removed, and it applies to
            every organization.
          </DialogDescription>
        </DialogHeader>
        {publication.step === "preparing" && (
          <p className="text-sm text-muted-foreground">Saving the draft…</p>
        )}
        {"notice" in publication && <Notice>{publication.notice}</Notice>}
        {publication.step === "review" && (
          <PublicationForm
            key={publication.review.version}
            kind={kind}
            review={publication.review}
            busy={Boolean(publication.busy)}
            onPublish={publish}
            onCancel={close}
          />
        )}
        {publication.step === "unknown" && (
          <>
            <Notice>
              The server did not answer, so it is not known whether this was
              published. Check before doing anything else.
            </Notice>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={close}>
                Close
              </Button>
              <Button type="button" disabled={publication.busy} onClick={check}>
                Check again
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
