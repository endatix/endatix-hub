import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SidebarProvider, useSidebar } from "@/components/ui/sidebar";
import { Result } from "@/lib/result";
import { changeHubGuideAction } from "../change-hub-guide.action";
import { HubGuideProvider, useHubGuide } from "../hub-guide-provider";
import type { FirstStep, HubGuide, HubGuideRead } from "../types";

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
      <button onClick={() => actions.recordFinished(DONE)}>seen</button>
      <button onClick={() => setOpen(false)}>close menu</button>
    </>
  );
}

async function renderHub(first: HubGuide | null) {
  let promise = Promise.resolve<HubGuideRead>(first);
  const hub = (from: Promise<HubGuideRead>) => (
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
    layoutReads: (next: HubGuideRead | Promise<HubGuideRead>) =>
      act(async () => {
        promise = Promise.resolve(next);
        view.rerender(hub(promise));
      }),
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
    await click("seen");
    await hub.layoutReads(guide({ seenEdition: 1, checklist: null }));
    const later = shown();
    await hub.goTo("/forms");
    await click("dismiss");

    // Assert
    expect(finished.done).toEqual([true, true]);
    expect(later.done).toEqual([true, true]);
    expect(shown().done).toBeNull();
    expect(answers).toHaveBeenCalledTimes(1);
  });

  it("does not record a finished state that nothing has shown yet", async () => {
    // Act
    await renderHub(guide({ seenEdition: 0, checklist: DONE }));
    const before = change.mock.calls.length;
    await click("seen");

    // Assert
    expect(shown().done).toEqual([true, true]);
    expect(before).toBe(0);
    expect(change).toHaveBeenCalledExactlyOnceWith({
      checklistDismissed: true,
    });
  });

  it("drops a finished state nobody has seen when a step is open again", async () => {
    // Arrange
    const hub = await renderHub(guide({ seenEdition: 1 }));
    apiHas(guide({ seenEdition: 1, checklist: DONE }));
    await hub.goTo("/settings");

    // Act
    await hub.layoutReads(guide({ seenEdition: 1 }));

    // Assert
    expect(shown().done).toEqual([true, false]);
    expect(change).not.toHaveBeenCalled();
  });

  it("does not take a new person who finishes for one who never needed it", async () => {
    // Arrange
    change.mockResolvedValue(Result.error("not saved"));
    const hub = await renderHub(guide());
    apiHas(guide({ checklist: DONE }));

    // Act
    await hub.goTo("/settings");

    // Assert
    expect(shown().done).toEqual([true, true]);
    expect(change).not.toHaveBeenCalledWith(
      expect.objectContaining({ checklistDismissed: true }),
    );
  });

  it("keeps the ticks when the layout cannot read them, but not without a guide", async () => {
    // Arrange
    const hub = await renderHub(guide({ seenEdition: 1 }));

    // Act
    await hub.layoutReads(undefined);
    const failed = shown();
    await hub.layoutReads(null);

    // Assert
    expect(failed.done).toEqual([true, false]);
    expect(shown().done).toBeNull();
  });

  it("ignores a layout read that started before the newest one", async () => {
    // Arrange
    const hub = await renderHub(guide({ seenEdition: 1 }));
    let endSlowRead: (value: HubGuide) => void = () => {};
    await hub.layoutReads(
      new Promise((resolve) => {
        endSlowRead = resolve;
      }),
    );
    apiHas(
      guide({ seenEdition: 1, checklist: DONE.slice(0, 1).concat(TO_DO) }),
    );
    await hub.goTo("/folders");

    // Act
    await act(async () => endSlowRead(guide({ seenEdition: 1 })));

    // Assert
    expect(shown().done).toEqual([true, true, false]);
  });

  it("comes back also when the layout reads it at the same time", async () => {
    // Arrange
    const hub = await renderHub(guide({ seenEdition: 1, checklist: null }));
    let endRead: (value: Response) => void = () => {};
    answers.mockReturnValue(
      new Promise((resolve) => {
        endRead = resolve;
      }),
    );
    await click("show");
    await hub.layoutReads(guide({ seenEdition: 1 }));

    // Act
    await act(async () =>
      endRead(Response.json(guide({ seenEdition: 1, checklist: DONE }))),
    );

    // Assert
    expect(shown().done).toEqual([true, false]);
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

  it("comes back for a new person with nothing left to do, whose first record failed", async () => {
    // Arrange
    change.mockResolvedValueOnce(Result.error("No."));
    await renderHub(guide({ checklist: DONE }));
    const first = shown();
    apiHas(guide({ checklist: DONE }));

    // Act
    await click("show");

    // Assert
    expect(first).toMatchObject({ done: null, opensByItself: false });
    expect(shown()).toMatchObject({
      popup: "checklist",
      done: [true, true],
      opensByItself: false,
    });
  });

  it("stays away for them when it could not be brought back", async () => {
    // Arrange
    change.mockResolvedValue(Result.error("No."));
    await renderHub(guide({ checklist: DONE }));

    // Act
    await click("show");

    // Assert
    expect(shown()).toMatchObject({ popup: null, done: null });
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

  it("wins over the tour, which then waits behind its badge", async () => {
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
