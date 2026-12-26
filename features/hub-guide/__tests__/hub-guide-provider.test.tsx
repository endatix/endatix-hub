import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Result } from "@/lib/result";
import { HubGuideProvider, useHubGuide } from "../hub-guide-provider";
import { recordSeenEditionAction } from "../record-seen-edition.action";
import type { HubGuide, ReleaseEdition } from "../types";

vi.mock("../record-seen-edition.action", () => ({
  recordSeenEditionAction: vi.fn(),
}));

const RELEASES = [{ edition: 1, major: true }];

function Probe() {
  const { popup, unseen, seenBefore, openTour, closePopup } = useHubGuide();
  return (
    <>
      <output>{JSON.stringify({ popup, unseen, seenBefore })}</output>
      <button onClick={openTour}>open</button>
      <button onClick={closePopup}>close</button>
    </>
  );
}

const provider = (guide: HubGuide | null, releases: ReleaseEdition[]) => (
  <HubGuideProvider guide={Promise.resolve(guide)} releases={releases}>
    <Probe />
  </HubGuideProvider>
);
const author = (seenEdition: number | null): HubGuide => ({
  seenEdition,
  canEditForms: true,
});
const shown = () => JSON.parse(screen.getByRole("status").textContent ?? "");

async function renderGuide(
  guide: HubGuide | null,
  releases: ReleaseEdition[] = RELEASES,
) {
  // Act flushes the promise the layout passes down.
  return act(async () => render(provider(guide, releases)));
}

describe("HubGuideProvider", () => {
  beforeEach(() => {
    vi.mocked(recordSeenEditionAction).mockReset();
    vi.mocked(recordSeenEditionAction).mockResolvedValue(
      Result.success(undefined),
    );
  });

  it.each([
    ["the newest edition", RELEASES, 1],
    ["0 while no release has news", [], 0],
  ])("records %s for a new person, and shows nothing", async (_, list, n) => {
    // Act
    await renderGuide(author(null), list);

    // Assert
    expect(recordSeenEditionAction).toHaveBeenCalledExactlyOnceWith(n);
    expect(shown()).toMatchObject({ popup: null, unseen: false });
  });

  it("counts opening as seen, and remembers what was new when it opened", async () => {
    // Arrange
    await renderGuide(author(0));

    // Act
    fireEvent.click(screen.getByText("open"));

    // Assert
    expect(recordSeenEditionAction).toHaveBeenCalledExactlyOnceWith(1);
    expect(shown()).toEqual({ popup: "tour", unseen: false, seenBefore: 0 });
  });

  it("closes, and writes nothing when the tour is opened again", async () => {
    // Arrange
    await renderGuide(author(0));
    fireEvent.click(screen.getByText("open"));

    // Act
    fireEvent.click(screen.getByText("close"));
    const closed = shown();
    fireEvent.click(screen.getByText("open"));

    // Assert
    expect(closed.popup).toBeNull();
    expect(shown()).toMatchObject({ popup: "tour", seenBefore: 1 });
    expect(recordSeenEditionAction).toHaveBeenCalledTimes(1);
  });

  it("opens the tour without a record, and writes nothing", async () => {
    // Arrange
    await renderGuide(null);

    // Act
    fireEvent.click(screen.getByText("open"));

    // Assert
    expect(shown()).toEqual({ popup: "tour", unseen: false, seenBefore: null });
    expect(recordSeenEditionAction).not.toHaveBeenCalled();
  });

  it("records an opening from before the guide arrived", async () => {
    // Arrange
    let arrive: (guide: HubGuide) => void = () => {};
    const guide = new Promise<HubGuide>((resolve) => {
      arrive = resolve;
    });
    render(
      <HubGuideProvider guide={guide} releases={RELEASES}>
        <Probe />
      </HubGuideProvider>,
    );
    fireEvent.click(screen.getByText("open"));
    fireEvent.click(screen.getByText("close"));

    // Act
    await act(async () => arrive(author(0)));

    // Assert
    expect(recordSeenEditionAction).toHaveBeenCalledExactlyOnceWith(1);
    expect(shown()).toMatchObject({ popup: null, unseen: false });
  });

  it("stays seen on this page when the write fails and the page reads the old value again", async () => {
    // Arrange
    vi.mocked(recordSeenEditionAction).mockRejectedValue(new Error("offline"));
    const view = await renderGuide(author(0));
    await act(async () => fireEvent.click(screen.getByText("open")));

    // Act
    await act(async () => view.rerender(provider(author(0), RELEASES)));

    // Assert
    expect(shown().unseen).toBe(false);
  });

  it("drops the record when the session changes to one without it", async () => {
    // Arrange
    const view = await renderGuide(author(0));
    const before = shown().unseen;

    // Act
    await act(async () => view.rerender(provider(null, RELEASES)));

    // Assert
    expect(before).toBe(true);
    expect(shown().unseen).toBe(false);
  });
});
