import { useContext, useEffect, useMemo, useSyncExternalStore } from "react";
import type { StoreImage } from "../../rich-text/ui/image-upload-context";
import type { ConversionSession } from "../conversion-session";
import { ImageReviewView, type ImageReviewState } from "../image-review-view";
import { OriginalImageUploadContext } from "../original-image-upload-context";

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

export function useImageConversion(session?: ConversionSession) {
  const store = useContext(OriginalImageUploadContext);
  const view = useMemo(() => session && reviewView(session, store), [session, store]);
  useEffect(() => {
    view?.resume();
    return view?.stop;
  }, [view]);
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
