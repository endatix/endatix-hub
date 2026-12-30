import { act, render, screen } from "@testing-library/react";
import { Suspense } from "react";
import { describe, expect, it, vi } from "vitest";
import { RecoveryNotices } from "../set-aside-notice";
import type { TextKeeper } from "../text-keeper";
import type { OpenFormDraft } from "../use-form-draft";

// The app router's `next/dynamic`, which the build swaps in: only it can hide what is around it.
vi.mock("next/dynamic", async () => {
  const app = await import("next/dist/shared/lib/app-dynamic");
  // A CommonJS module: its function is one level down.
  return {
    default:
      (app.default as unknown as { default?: unknown }).default ?? app.default,
  };
});

const loaded = vi.hoisted(() => vi.fn());
// Holds the notice's code back, so a test can look at the page while it loads.
const code = vi.hoisted(() => {
  let arrive = () => {};
  const arrived = new Promise<void>((resolve) => (arrive = resolve));
  return { arrive: () => arrive(), arrived };
});
vi.mock("../kept-text-notice", async () => {
  loaded();
  await code.arrived;
  return { KeptTextNotice: () => <p>your JSON was not saved</p> };
});

function setup() {
  let offered: object | undefined;
  let changed = () => {};
  const keptText = {
    offer: () => offered,
    subscribe: (listener: () => void) => {
      changed = listener;
      return () => undefined;
    },
  } as unknown as TextKeeper;
  const draft = { keptText, setAside: [] } as unknown as OpenFormDraft;
  const offer = () =>
    act(async () => {
      offered = {};
      changed();
    });
  return { draft, offer };
}

const page = (draft: OpenFormDraft) => (
  <Suspense fallback={<p>loading the page</p>}>
    <p>canvas</p>
    <RecoveryNotices draft={draft} save={vi.fn()} openText={vi.fn()} />
  </Suspense>
);

describe("RecoveryNotices", () => {
  it("does not fetch the notice's code while nothing is offered", async () => {
    // Arrange & Act
    render(page(setup().draft));
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));

    // Assert
    expect(loaded).not.toHaveBeenCalled();
  });

  it("leaves the designer on screen while the notice's code loads", async () => {
    // Arrange
    const { draft, offer } = setup();
    render(page(draft));

    // Act
    await offer();

    // Assert
    expect(screen.queryByText("loading the page")).toBeNull();
    expect(screen.getByText("canvas")).toBeTruthy();
    code.arrive();
    expect(await screen.findByText("your JSON was not saved")).toBeTruthy();
  });
});
