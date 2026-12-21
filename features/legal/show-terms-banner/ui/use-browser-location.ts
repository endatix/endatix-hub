"use client";

import { useSyncExternalStore } from "react";
import { withoutBasePath } from "@/lib/hosting/base-path";

export interface BrowserLocation {
  /** The app route: the base path is dropped. */
  pathname: string;
  search: string;
}

/** Fired on `window` after a patched `pushState` or `replaceState`. */
export const LOCATION_CHANGE_EVENT = "endatix:locationchange";

/**
 * The address without `next/navigation` (which would duplicate a shared chunk
 * on every public route), or `null` on the server and during hydration.
 */
export function useBrowserLocation(): BrowserLocation | null {
  const href = useSyncExternalStore(subscribeToLocation, readHref, readNoHref);
  if (href === null) return null;
  const url = new URL(href);
  return { pathname: withoutBasePath(url.pathname), search: url.search };
}

function readHref(): string {
  return window.location.href;
}

function readNoHref(): null {
  return null;
}

type NavigationTarget = EventTarget & { currentEntry?: unknown };

/**
 * Next navigates with `history.pushState`, which fires no `popstate`. The
 * Navigation API reports it as `currententrychange`; without that API the
 * History methods are patched while anything listens. Next pushes inside
 * `useInsertionEffect`, where React refuses updates, so changes are reported
 * a microtask later.
 */
export function subscribeToLocation(onChange: () => void) {
  const later = () => queueMicrotask(onChange);
  const navigation = (window as Window & { navigation?: NavigationTarget })
    .navigation;
  const event = navigation ? "currententrychange" : LOCATION_CHANGE_EVENT;
  const target: EventTarget = navigation ?? window;
  if (!navigation) holdHistoryPatch();
  window.addEventListener("popstate", later);
  target.addEventListener(event, later);
  return () => {
    window.removeEventListener("popstate", later);
    target.removeEventListener(event, later);
    if (!navigation) releaseHistoryPatch();
  };
}

let holders = 0;
let restoreHistory: (() => void) | null = null;

function holdHistoryPatch() {
  holders += 1;
  restoreHistory ??= patchHistory();
}

function releaseHistoryPatch() {
  holders -= 1;
  if (holders > 0) return;
  restoreHistory?.();
  restoreHistory = null;
}

type HistoryMethod = History["pushState"];

/** Wraps both methods once; restores them unless someone wrapped them since. */
function patchHistory(): () => void {
  const { history } = window;
  const original = {
    pushState: history.pushState,
    replaceState: history.replaceState,
  };
  const patched = {
    pushState: wrapped(original.pushState),
    replaceState: wrapped(original.replaceState),
  };
  Object.assign(history, patched);
  return () => {
    if (history.pushState === patched.pushState)
      history.pushState = original.pushState;
    if (history.replaceState === patched.replaceState)
      history.replaceState = original.replaceState;
  };
}

function wrapped(method: HistoryMethod): HistoryMethod {
  return (...args) => {
    method.apply(window.history, args);
    window.dispatchEvent(new Event(LOCATION_CHANGE_EVENT));
  };
}
