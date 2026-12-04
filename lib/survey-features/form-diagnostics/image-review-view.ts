import type { StoreImage } from "../rich-text/ui/image-upload-context";
import { convertImages } from "./convert-images";
import type { ConversionSession, ImageSnapshot } from "./conversion-session";

export function count(value: number, unit: string) {
  return `${value.toLocaleString()} ${unit}${value === 1 ? "" : "s"}`;
}

function report(snapshot: ImageSnapshot) {
  const { eligible, files, skipped } = snapshot.inventory;
  return `${count(eligible.length, "placement")} converted using ${count(files.length, "stored image")}. ${skipped.length} skipped.`;
}

function outcomeMessage(
  result: Awaited<ReturnType<typeof convertImages>>,
  snapshot: ImageSnapshot,
) {
  if (result === "converted") return report(snapshot);
  if (result === "stale")
    return "The definition changed. Review again. No changes applied.";
  if (result === "cancelled") return "Cancelled. No changes applied.";
  const reason = result.reason ? ` ${result.reason}` : "";
  return `Upload failed at ${result.failed}.${reason} No changes applied. Retry conversion.`;
}

export type ImageReviewState = {
  snapshot?: ImageSnapshot;
  expanded: boolean;
  busy: boolean;
  done: boolean;
  retry: boolean;
  stale: boolean;
  message: string;
};
/** The image review state machine: scan, convert, cancel, undo. No React. */
export class ImageReviewView {
  private request?: AbortController;
  private readonly listeners = new Set<() => void>();
  private state: ImageReviewState = {
    expanded: false,
    busy: false,
    done: false,
    retry: false,
    stale: false,
    message: "",
  };
  constructor(
    private readonly session: ConversionSession,
    private readonly store: StoreImage | null,
  ) {}

  subscribe = (notify: () => void) => {
    const listener = () => notify();
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  read = () => this.state;
  private update(change: Partial<ImageReviewState>) {
    this.state = { ...this.state, ...change };
    this.listeners.forEach((listener) => listener());
  }
  scan = () => {
    try {
      const last = this.session.lastConversion;
      this.update({
        snapshot: last ?? this.session.review(),
        done: Boolean(last),
        retry: false,
        stale: false,
        message: last ? report(last) : "",
      });
    } catch {
      this.update({
        snapshot: undefined,
        message:
          "Cannot match the stored definition to the editor. Review your changes.",
      });
    }
  };
  open = () => {
    if (!this.state.done) this.scan();
    this.update({ expanded: true });
  };
  close = () => {
    if (this.request) this.request.abort();
    else this.update({ expanded: false });
  };
  stop = () => {
    if (!this.request) return;
    this.request.abort();
    this.request = undefined;
    this.update({ busy: false, message: "Cancelled. No changes applied." });
  };
  resume = () => {
    const snapshot = this.state.snapshot;
    if (snapshot && !this.state.done && this.session.current(snapshot)) return;
    this.scan();
  };
  undo = () => {
    if (!this.session.undo()) {
      this.update({
        message: "The definition changed. Undo the later edits first.",
      });
      return;
    }
    this.scan();
    this.update({ message: "Conversion undone." });
  };
  private async transfer(snapshot: ImageSnapshot, controller: AbortController, store: StoreImage) {
    const result = await convertImages(this.session, snapshot, {
      store, signal: controller.signal, progress: message => this.update({ message }),
    });
    if (this.request !== controller) return;
    this.update({ done: result === "converted", retry: typeof result === "object", stale: result === "stale",
      expanded: typeof result === "object" || result === "cancelled",
      message: outcomeMessage(result, snapshot) });
  }
  convert = async () => {
    const snapshot = this.state.snapshot;
    if (!snapshot || !this.store || this.request) return;
    const controller = new AbortController();
    this.request = controller;
    this.update({ busy: true });
    try { await this.transfer(snapshot, controller, this.store); }
    catch { this.update({ message: "Could not apply this review. Review images again.", expanded: false }); }
    finally {
      if (this.request === controller) { this.request = undefined; this.update({ busy: false }); }
    }
  };
}
