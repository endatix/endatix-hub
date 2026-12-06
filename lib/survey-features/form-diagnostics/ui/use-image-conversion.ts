import { useContext, useEffect, useMemo, useSyncExternalStore } from "react";
import { ImageUploadContext, type StoreImage } from "../../rich-text/ui/image-upload-context";
import type { ConversionSession } from "../conversion-session";
import { ImageReviewView, type ImageReviewState } from "../image-review-view";

const emptyView: ImageReviewState = { expanded: false, busy: false, done: false, retry: false, stale: false, message: "" };
const readEmpty = () => emptyView;
const subscribeEmpty = () => () => {};
const views = new WeakMap<ConversionSession, { store: StoreImage | null; view: ImageReviewView }>();
function reviewView(session: ConversionSession, store: StoreImage | null) {
  const previous = views.get(session);
  if (previous?.store === store) return previous.view;
  const view = new ImageReviewView(session, store);
  views.set(session, { store, view });
  return view;
}

/** A new `revision` (the form analyzed again) reviews the images again when the definition changed. */
export function useImageConversion(session?: ConversionSession, revision?: object) {
  const store = useContext(ImageUploadContext);
  const view = useMemo(() => session && reviewView(session, store), [session, store]);
  useEffect(() => {
    view?.resume();
  }, [view, revision]);
  useEffect(() => view?.stop, [view]);
  const read = view?.read ?? readEmpty;
  const { snapshot, ...state } = useSyncExternalStore(view?.subscribe ?? subscribeEmpty, read, read);
  return {
    ...state,
    review: snapshot?.inventory,
    snapshot,
    enabled: Boolean(store),
    convert: view?.convert,
    undo: view?.undo,
    open: view?.open,
    close: view?.close,
  };
}
