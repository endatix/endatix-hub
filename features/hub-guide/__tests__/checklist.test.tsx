import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SidebarProvider, useSidebar } from "@/components/ui/sidebar";
import { Result } from "@/lib/result";
import { changeHubGuideAction } from "../change-hub-guide.action";
import { HubGuideProvider, useHubGuide } from "../hub-guide-provider";
import type { FirstStep, HubGuide } from "../types";

const location = vi.hoisted(() => ({ pathname: "/forms" }));
vi.mock("next/navigation", () => ({ usePathname: () => location.pathname }));
vi.mock("../change-hub-guide.action", () => ({
  changeHubGuideAction: vi.fn(),
}));

const RELEASES = [{ edition: 1, major: true }];
const TO_DO: FirstStep[] = [
  { step: "CreateForm", done: true },
  { step: "PublishForm", done: false },
];
const DONE = TO_DO.map((step) => ({ ...step, done: true }));
const guide = (change: Partial<HubGuide> = {}): HubGuide => ({
  seenEdition: null,
  canEditForms: true,
  checklist: TO_DO,
  canGetStarted: true,
  ...change,
});
const answers = vi.fn();
const change = vi.mocked(changeHubGuideAction);

function Probe() {
  const { popup, checklist, opensByItself, ...actions } = useHubGuide();
  const { open, setOpen } = useSidebar();
  const done = checklist?.map((step) => step.done) ?? null;
  return (
    <>
      <output>{JSON.stringify({ popup, done, opensByItself, open })}</output>
      <button onClick={actions.openTour}>tour</button>
      <button onClick={actions.dismissChecklist}>dismiss</button>
      <button onClick={actions.showChecklist}>show</button>
      <button onClick={() => setOpen(false)}>close menu</button>
    </>
  );
}

async function renderHub(first: HubGuide | null) {
  const promise = Promise.resolve(first);
  const hub = (from: Promise<HubGuide | null>) => (
    <SidebarProvider defaultOpen={false}>
      <HubGuideProvider guide={from} releases={RELEASES}>
        <Probe />
      </HubGuideProvider>
    </SidebarProvider>
  );
  const view = await act(async () => render(hub(promise)));
  return {
    goTo: (pathname: string) =>
      act(async () => {
        location.pathname = pathname;
        view.rerender(hub(promise));
      }),
    layoutReads: (next: HubGuide | null) =>
      act(async () => view.rerender(hub(Promise.resolve(next)))),
  };
}
const shown = () => JSON.parse(screen.getByRole("status").textContent ?? "");
const click = (name: string) =>
  act(async () => fireEvent.click(screen.getByText(name)));
const apiHas = (next: HubGuide | null) =>
  answers.mockImplementation(async () => Response.json(next));

describe("the Get started checklist", () => {
  beforeEach(() => {
    location.pathname = "/forms";
    change.mockReset().mockResolvedValue(Result.success(undefined));
    answers.mockReset();
    vi.stubGlobal("fetch", answers);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("shows for a new person and opens the menu once", async () => {
    // Arrange
    const hub = await renderHub(guide());
    const first = shown();
    apiHas(guide({ seenEdition: null }));

    // Act
    await click("close menu");
    await hub.goTo("/folders");

    // Assert
    expect(first).toMatchObject({ popup: "checklist", open: true });
    expect(shown()).toMatchObject({ done: [true, false], open: false });
  });

  it("leaves the menu as it is for someone who was here before", async () => {
    // Act
    await renderHub(guide({ seenEdition: 1 }));

    // Assert
    expect(shown()).toMatchObject({ done: [true, false], open: false });
    expect(change).not.toHaveBeenCalled();
  });

  it.each([
    ["every step is done", DONE],
    ["the person may do none", []],
  ])("puts it away with the first record when %s", async (_name, checklist) => {
    // Act
    await renderHub(guide({ checklist }));

    // Assert
    expect(shown()).toMatchObject({ popup: null, done: null, open: false });
    expect(change).toHaveBeenCalledExactlyOnceWith({
      seenEdition: 1,
      checklistDismissed: true,
    });
  });

  it("reads again on the next page, and shows the finished state until it is closed", async () => {
    // Arrange
    const hub = await renderHub(guide({ seenEdition: 1 }));
    apiHas(guide({ seenEdition: 1, checklist: DONE }));

    // Act
    await hub.goTo("/settings");
    const finished = shown();
    await hub.layoutReads(guide({ seenEdition: 1, checklist: null }));
    const later = shown();
    await hub.goTo("/forms");
    await click("dismiss");

    // Assert
    expect(finished.done).toEqual([true, true]);
    expect(later.done).toEqual([true, true]);
    expect(shown().done).toBeNull();
    expect(answers).toHaveBeenCalledTimes(1);
    expect(change).toHaveBeenCalledWith({ checklistDismissed: true });
  });

  it("shows the finished state to someone whose last step was done elsewhere", async () => {
    // Act
    await renderHub(guide({ seenEdition: 0, checklist: DONE }));

    // Assert
    expect(shown().done).toEqual([true, true]);
    expect(change).toHaveBeenCalledExactlyOnceWith({
      checklistDismissed: true,
    });
  });

  it("keeps the ticks when it cannot be read again", async () => {
    // Arrange
    const hub = await renderHub(guide({ seenEdition: 1 }));
    answers.mockRejectedValue(new TypeError("offline"));

    // Act
    await hub.goTo("/folders");

    // Assert
    expect(answers).toHaveBeenCalledTimes(1);
    expect(shown().done).toEqual([true, false]);
  });

  it("stays away on this page after a write that failed, and is not read any more", async () => {
    // Arrange
    const hub = await renderHub(guide({ seenEdition: 1 }));
    change.mockRejectedValue(new Error("offline"));

    // Act
    await click("dismiss");
    await hub.goTo("/folders");

    // Assert
    expect(shown().done).toBeNull();
    expect(answers).not.toHaveBeenCalled();
  });

  it("comes back with the steps of now, also after it was finished", async () => {
    // Arrange
    await renderHub(guide({ seenEdition: 1, checklist: DONE }));
    await click("dismiss");
    apiHas(guide({ seenEdition: 1 }));

    // Act
    await click("show");

    // Assert
    expect(change).toHaveBeenLastCalledWith({ checklistDismissed: false });
    expect(shown().done).toEqual([true, false]);
  });

  it.each([
    ["cannot be saved", () => change.mockResolvedValue(Result.error("no"))],
    ["cannot be read", () => answers.mockRejectedValue(new Error("offline"))],
  ])("does not come back when that %s", async (_name, fail) => {
    // Arrange
    await renderHub(guide({ seenEdition: 1, checklist: null }));
    apiHas(guide({ seenEdition: 1 }));
    fail();

    // Act
    await click("show");

    // Assert
    expect(shown().done).toBeNull();
  });

  it("wins over the tour, which then waits for the next visit", async () => {
    // Arrange
    await renderHub(guide({ seenEdition: 0 }));
    const both = shown();

    // Act
    await click("dismiss");
    const alone = shown();
    await click("tour");

    // Assert
    expect(both).toMatchObject({ popup: "checklist", opensByItself: false });
    expect(alone).toMatchObject({ popup: null, opensByItself: false });
    expect(shown().popup).toBe("tour");
  });
});
