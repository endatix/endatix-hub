import { render, screen } from "@testing-library/react";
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

const keptText = {
  offer: () => undefined,
  subscribe: () => () => undefined,
} as unknown as TextKeeper;
const draft = { keptText, setAside: [] } as unknown as OpenFormDraft;

describe("RecoveryNotices", () => {
  it("leaves the designer on screen while the notice's code loads", () => {
    // Arrange & Act
    render(
      <Suspense fallback={<p>loading the page</p>}>
        <p>canvas</p>
        <RecoveryNotices draft={draft} save={vi.fn()} openText={vi.fn()} />
      </Suspense>,
    );

    // Assert
    expect(screen.queryByText("loading the page")).toBeNull();
    expect(screen.getByText("canvas")).toBeTruthy();
  });
});
