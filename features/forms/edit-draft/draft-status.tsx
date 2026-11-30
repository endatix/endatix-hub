"use client";

import { StatusPopover } from "./status-popover";
import { Button } from "@/components/ui/button";
import { useRouter } from "next/navigation";
import { downloadText } from "@/lib/utils/files-download";
import type { DraftAutosave, DraftView } from "@/lib/survey-features/draft-autosave/controller";
import { useEditorDraft } from "./draft-editor-context";
import { toast } from "@/components/ui/toast";

export function DraftAccessAction({ reason, controller }: Readonly<{ reason: "auth" | "modeChanged"; controller: DraftAutosave }>) {
  const router = useRouter();
  if (reason === "auth") {
    const signIn = () => router.push(`/signin?returnUrl=${encodeURIComponent(location.pathname + location.search)}`);
    return <Button size="sm" onClick={signIn}>Sign in</Button>;
  }
  const download = () => downloadText(controller.rawText ?? controller.localDocument, "local-form-draft.json", "application/json");
  return <Button size="sm" onClick={download}>Download local changes</Button>;
}

export async function reloadEditorDraft(controller: DraftAutosave) {
  try {
    if (!await controller.reloadAfterDiscard(() => window.location.reload())) toast.info("Your changes moved. Review them before reloading.");
  } catch { toast.error("Could not keep your changes. The designer has not reloaded."); }
}

function SaveAction({ view, controller }: Readonly<{ view: DraftView; controller: DraftAutosave }>) {
  if (view.status === "auth" || view.status === "modeChanged") return <DraftAccessAction controller={controller} reason={view.status}/>;
  if (view.status !== "error") return null;
  if (controller.needsDiscardReload) return <Button size="sm" variant="outline" onClick={() => void reloadEditorDraft(controller)}>Reload</Button>;
  return <Button size="sm" variant="outline" onClick={() => void controller.resume()}>Retry</Button>;
}

export function DraftSaveStatus({ hasUnsavedChanges }: Readonly<{ hasUnsavedChanges: boolean }>) {
  const draft = useEditorDraft();
  if (!draft) return null;
  return <span className="flex min-w-0 items-center gap-2">
    <StatusPopover draft={draft} dirty={hasUnsavedChanges}/>
    <SaveAction {...draft} />
  </span>;
}
