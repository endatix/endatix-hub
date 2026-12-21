import { afterEach, describe, expect, it, vi } from "vitest";
import {
  LOCATION_CHANGE_EVENT,
  subscribeToLocation,
} from "../use-browser-location";

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("subscribeToLocation", () => {
  afterEach(() => {
    delete (window as { navigation?: unknown }).navigation;
    window.history.pushState({}, "", "/");
  });

  it("without the Navigation API, reports pushState and replaceState and restores History on the last unsubscribe", async () => {
    const pushState = window.history.pushState;
    const replaceState = window.history.replaceState;
    const first = vi.fn();
    const second = vi.fn();
    const stopFirst = subscribeToLocation(first);
    const stopSecond = subscribeToLocation(second);

    window.history.pushState({}, "", "/forms");
    window.history.replaceState({}, "", "/folders");
    await flush();

    expect(first).toHaveBeenCalledTimes(2);
    expect(second).toHaveBeenCalledTimes(2);
    stopFirst();
    expect(window.history.pushState).not.toBe(pushState);
    stopSecond();
    expect(window.history.pushState).toBe(pushState);
    expect(window.history.replaceState).toBe(replaceState);
  });

  it("with the Navigation API, listens to it and leaves History alone", async () => {
    const navigation = new EventTarget();
    (window as { navigation?: unknown }).navigation = navigation;
    const pushState = window.history.pushState;
    const onChange = vi.fn();
    const stop = subscribeToLocation(onChange);

    expect(window.history.pushState).toBe(pushState);
    navigation.dispatchEvent(new Event("currententrychange"));
    window.dispatchEvent(new Event(LOCATION_CHANGE_EVENT));
    await flush();

    expect(onChange).toHaveBeenCalledTimes(1);
    stop();
  });

  it("reports back and forward through popstate", async () => {
    const onChange = vi.fn();
    const stop = subscribeToLocation(onChange);

    window.dispatchEvent(new PopStateEvent("popstate"));
    await flush();

    expect(onChange).toHaveBeenCalledTimes(1);
    stop();
  });
});
