// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { SurveyCreatorModel } from "survey-creator-core";
import { SURVEY_CREATOR_BUILT_IN_TAB } from "@/lib/survey-js";
import { useCreatorTabUrl } from "../ui/use-creator-tab-url";
import { keepShownPageTree } from "../use-cases/keep-shown-page";
import { hidePreviewTab, togglePreview } from "../use-cases/preview-mode";

let searchParams = new URLSearchParams();

vi.mock("next/navigation", () => ({
  useSearchParams: () => searchParams,
}));

const newCreator = () =>
  new SurveyCreatorModel({ showDesignerTab: true, showPreview: true });

describe("useCreatorTabUrl", () => {
  beforeEach(() => {
    searchParams = new URLSearchParams();
    window.history.replaceState(null, "", "/forms/1/design");
    vi.spyOn(window.history, "replaceState");
  });

  it("writes preview to the URL with history.replaceState", () => {
    // Arrange
    const creator = newCreator();
    renderHook(() => useCreatorTabUrl(creator));

    // Act
    act(() => {
      creator.activeTab = SURVEY_CREATOR_BUILT_IN_TAB.preview;
    });

    // Assert
    expect(window.history.replaceState).toHaveBeenCalledWith(
      null,
      "",
      "/forms/1/design?tab=preview",
    );
  });

  it("omits tab from the URL when returning to Design", () => {
    // Arrange
    window.history.replaceState(null, "", "/forms/1/design?tab=preview");
    searchParams = new URLSearchParams("tab=preview");
    const creator = newCreator();
    creator.activeTab = SURVEY_CREATOR_BUILT_IN_TAB.preview;
    renderHook(() => useCreatorTabUrl(creator));
    vi.mocked(window.history.replaceState).mockClear();

    // Act
    act(() => {
      creator.activeTab = SURVEY_CREATOR_BUILT_IN_TAB.designer;
    });

    // Assert
    expect(window.history.replaceState).toHaveBeenCalledWith(
      null,
      "",
      "/forms/1/design",
    );
  });

  it("keeps other search params and the hash", () => {
    // Arrange
    window.history.replaceState(null, "", "/forms/1/design?foo=bar#toolbox");
    const creator = newCreator();
    renderHook(() => useCreatorTabUrl(creator));
    vi.mocked(window.history.replaceState).mockClear();

    // Act
    act(() => {
      creator.activeTab = SURVEY_CREATOR_BUILT_IN_TAB.preview;
    });

    // Assert
    expect(window.history.replaceState).toHaveBeenCalledWith(
      null,
      "",
      "/forms/1/design?foo=bar&tab=preview#toolbox",
    );
  });

  it("does not call replaceState when the tab query is already current", () => {
    // Arrange
    window.history.replaceState(null, "", "/forms/1/design?tab=preview");
    searchParams = new URLSearchParams("tab=preview");
    const creator = newCreator();
    creator.activeTab = SURVEY_CREATOR_BUILT_IN_TAB.preview;
    renderHook(() => useCreatorTabUrl(creator));
    vi.mocked(window.history.replaceState).mockClear();

    // Act
    act(() => {
      creator.activeTab = SURVEY_CREATOR_BUILT_IN_TAB.preview;
    });

    // Assert
    expect(window.history.replaceState).not.toHaveBeenCalled();
  });
});

describe("Preview as a mode of the designer", () => {
  const { designer, preview, logic, json } = SURVEY_CREATOR_BUILT_IN_TAB;
  /** Next reads the address again after each history change. */
  const follow = (rerender: () => void) => {
    searchParams = new URLSearchParams(window.location.search);
    rerender();
  };
  const wentBack = () =>
    new Promise((resolve) =>
      window.addEventListener("popstate", resolve, { once: true }),
    );
  const openDesigner = (creator: SurveyCreatorModel) => {
    hidePreviewTab(creator);
    const next: { rerender?: () => void } = {};
    // Next listens first, and React renders its new address before the hook's own listener runs.
    // In the capture phase, as Chromium keeps the order of registration on `window` and jsdom does not.
    const nextHearsFirst = () => {
      // Another page is not rendered by this one.
      if (window.location.pathname !== "/forms/1/design") return;
      const { rerender } = next;
      if (rerender) act(() => follow(rerender));
    };
    window.addEventListener("popstate", nextHearsFirst, true);
    onTestFinished(() =>
      window.removeEventListener("popstate", nextHearsFirst, true),
    );
    const hook = renderHook(() =>
      useCreatorTabUrl(creator, { isPreviewStep: true }),
    );
    next.rerender = hook.rerender;
    return {
      ...hook,
      unmount() {
        window.removeEventListener("popstate", nextHearsFirst, true);
        hook.unmount();
      },
    };
  };

  /** jsdom has no Navigation API. A key per entry, kept when the entry is written anew. */
  let entries = 0;
  const giveEntriesKeys = () => {
    const push = window.history.pushState.bind(window.history);
    const replace = window.history.replaceState.bind(window.history);
    const keyed = (state: object | null, key: unknown) => ({ ...state, key });
    vi.spyOn(window.history, "pushState").mockImplementation(
      (state, unused, url) => push(keyed(state, `${++entries}`), unused, url),
    );
    vi.spyOn(window.history, "replaceState").mockImplementation(
      (state, unused, url) =>
        replace(keyed(state, window.history.state?.key), unused, url),
    );
    vi.stubGlobal("navigation", {
      get currentEntry() {
        return { key: window.history.state?.key };
      },
    });
  };

  beforeEach(() => {
    searchParams = new URLSearchParams();
    giveEntriesKeys();
    window.history.pushState(null, "", "/forms/1/design");
  });

  it("hides the tab, and still opens Preview from its address", () => {
    // Arrange
    window.history.replaceState(null, "", "/forms/1/design?tab=preview");
    searchParams = new URLSearchParams("tab=preview");
    const creator = newCreator();

    // Act
    openDesigner(creator);

    // Assert
    expect(creator.activeTab).toBe(preview);
    expect(creator.tabbedMenu.visibleActions.map(({ id }) => id)).not.toContain(
      preview,
    );
    expect(window.location.search).toBe("?tab=preview");
  });

  it("goes back to the tab the author came from, by the browser's Back", async () => {
    // Arrange
    const creator = newCreator();
    const { rerender } = openDesigner(creator);
    act(() => {
      creator.activeTab = logic;
    });
    const steps = window.history.length;

    // Act
    act(() => togglePreview(creator));
    follow(rerender);
    const during = [creator.activeTab, window.history.length];
    const back = wentBack();
    window.history.back();
    await back;
    follow(rerender);

    // Assert
    expect(during).toEqual([preview, steps + 1]);
    expect(creator.activeTab).toBe(logic);
  });

  it("goes back by the same button, and leaves no steps behind", async () => {
    // Arrange
    const creator = newCreator();
    const { rerender } = openDesigner(creator);
    const steps = window.history.length;

    // Act
    for (let round = 0; round < 3; round++) {
      act(() => togglePreview(creator));
      follow(rerender);
      const back = wentBack();
      act(() => togglePreview(creator));
      await back;
      follow(rerender);
    }

    // Assert
    expect(creator.activeTab).toBe(designer);
    expect(window.location.search).toBe("");
    expect(window.history).toHaveLength(steps + 1);
  });

  it("adds no second step for the same tab when the author closes Preview by a tab", () => {
    // Arrange
    const creator = newCreator();
    const { rerender } = openDesigner(creator);
    const steps = window.history.length;

    // Act
    for (let round = 0; round < 3; round++) {
      act(() => togglePreview(creator));
      follow(rerender);
      act(() => {
        creator.activeTab = designer;
      });
      follow(rerender);
    }

    // Assert
    expect(window.location.search).toBe("");
    expect(window.history).toHaveLength(steps + 1);
  });

  it("returns to the tab the author chose in between, when Preview is opened again", async () => {
    // Arrange
    const creator = newCreator();
    const { rerender } = openDesigner(creator);
    act(() => togglePreview(creator));
    follow(rerender);
    act(() => {
      creator.activeTab = logic;
    });
    follow(rerender);
    act(() => togglePreview(creator));
    follow(rerender);
    const back = wentBack();

    // Act
    act(() => togglePreview(creator));
    await back;
    follow(rerender);

    // Assert
    expect(creator.activeTab).toBe(logic);
    expect(window.location.search).toBe("?tab=logic");
  });

  it("keeps the step when Next writes the entry's state anew, as after a rename", async () => {
    // Arrange
    const creator = newCreator();
    const { rerender } = openDesigner(creator);
    act(() => {
      creator.activeTab = logic;
    });
    act(() => togglePreview(creator));
    follow(rerender);
    const steps = window.history.length;
    window.history.replaceState({ __NA: true }, "");
    const back = wentBack();

    // Act
    act(() => togglePreview(creator));
    await back;
    follow(rerender);
    const returned = creator.activeTab;
    act(() => togglePreview(creator));

    // Assert
    expect(returned).toBe(logic);
    expect(window.history).toHaveLength(steps);
  });

  it("does not go back from a preview link opened later, after the step's page was left", () => {
    // Arrange
    const creator = newCreator();
    const { rerender } = openDesigner(creator);
    act(() => togglePreview(creator));
    follow(rerender);
    window.history.pushState(null, "", "/forms/1/design?tab=preview");
    const back = vi.spyOn(window.history, "back");

    // Act
    act(() => togglePreview(creator));

    // Assert
    expect(back).not.toHaveBeenCalled();
    expect(creator.activeTab).toBe(designer);
  });

  it("names the open tab in the address when the Creator refuses the browser's Back", async () => {
    // Arrange
    const creator = newCreator();
    const { rerender } = openDesigner(creator);
    act(() => togglePreview(creator));
    follow(rerender);
    act(() => {
      creator.activeTab = json;
    });
    follow(rerender);
    creator.onActiveTabChanging.add((_, options) => {
      options.allow = false;
    });
    const back = wentBack();

    // Act
    window.history.back();
    await back;

    // Assert
    expect(creator.activeTab).toBe(json);
    expect(window.location.search).toBe("?tab=json");
    expect(window.history.state?.endatixPreviewStep).toBeUndefined();
  });

  it("stays on the page after a Back that the Creator refused", async () => {
    // Arrange: a refused Back from Preview, then mended text and Designer.
    const creator = newCreator();
    const { rerender } = openDesigner(creator);
    act(() => togglePreview(creator));
    follow(rerender);
    act(() => {
      creator.activeTab = logic;
    });
    follow(rerender);
    let isRefusing = true;
    creator.onActiveTabChanging.add((_, options) => {
      if (isRefusing) options.allow = false;
    });
    const refused = wentBack();
    window.history.back();
    await refused;
    isRefusing = false;
    act(() => {
      creator.activeTab = designer;
    });
    act(() => togglePreview(creator));
    follow(rerender);

    // Act
    const closed = wentBack();
    act(() => togglePreview(creator));
    await closed;

    // Assert
    expect(window.location.pathname).toBe("/forms/1/design");
    expect(window.location.search).toBe("");
    expect(creator.activeTab).toBe(designer);
  });

  it("keeps the JSON tab's address while that tab waits for its editor", () => {
    // Arrange
    window.history.replaceState(null, "", "/forms/1/design?tab=json");
    searchParams = new URLSearchParams("tab=json");
    const creator = newCreator();
    creator.onActiveTabChanging.add((_, options) => {
      options.allow = false;
    });

    // Act
    openDesigner(creator);

    // Assert
    expect(creator.activeTab).toBe(designer);
    expect(window.location.search).toBe("?tab=json");
  });

  it("stays on the earlier tab when Next reports Preview only after Back", async () => {
    // Arrange
    const creator = newCreator();
    const { rerender } = openDesigner(creator);
    act(() => togglePreview(creator));
    const back = wentBack();

    // Act: Back, before React heard of Preview at all.
    window.history.back();
    await act(async () => {
      await back;
    });
    const atOnce = creator.activeTab;
    searchParams = new URLSearchParams("tab=preview");
    rerender();
    const whenLate = creator.activeTab;
    follow(rerender);

    // Assert
    expect([atOnce, whenLate, creator.activeTab]).toEqual([
      designer,
      designer,
      designer,
    ]);
    expect(window.location.search).toBe("");
  });

  it("keeps a press from before the editor is ready", () => {
    // Arrange
    const creator = newCreator();
    hidePreviewTab(creator);
    const { rerender } = renderHook(
      (shown: SurveyCreatorModel | null) =>
        useCreatorTabUrl(shown, { isPreviewStep: true }),
      { initialProps: null as SurveyCreatorModel | null },
    );

    // Act
    act(() => togglePreview(null));
    rerender(creator);

    // Assert
    expect(window.location.search).toBe("?tab=preview");
    expect(creator.activeTab).toBe(preview);
  });

  it("does not switch the tab when Back leaves the page", async () => {
    // Arrange
    window.history.replaceState(null, "", "/forms");
    window.history.pushState(null, "", "/forms/1/design?tab=logic");
    searchParams = new URLSearchParams("tab=logic");
    const creator = newCreator();
    openDesigner(creator);
    const back = wentBack();

    // Act
    window.history.back();
    await back;

    // Assert
    expect(window.location.pathname).toBe("/forms");
    expect(creator.activeTab).toBe(logic);
  });

  it("goes back once for two quick presses", async () => {
    // Arrange
    const creator = newCreator();
    const { rerender } = openDesigner(creator);
    act(() => togglePreview(creator));
    follow(rerender);
    const back = vi.spyOn(window.history, "back");
    const returned = wentBack();

    // Act
    act(() => {
      togglePreview(creator);
      togglePreview(creator);
    });
    await returned;
    follow(rerender);

    // Assert
    expect(back).toHaveBeenCalledTimes(1);
    expect(window.location.pathname).toBe("/forms/1/design");
    expect(creator.activeTab).toBe(designer);
  });

  it("opens Design from a link to the preview, without leaving the page", () => {
    // Arrange
    window.history.replaceState(null, "", "/forms/1/design?tab=preview");
    searchParams = new URLSearchParams("tab=preview");
    const creator = newCreator();
    openDesigner(creator);
    const back = vi.spyOn(window.history, "back");

    // Act
    act(() => togglePreview(creator));

    // Assert
    expect(back).not.toHaveBeenCalled();
    expect(creator.activeTab).toBe(designer);
    expect(window.location.search).toBe("");
  });

  it("keeps the address when the JSON tab does not let go", () => {
    // Arrange
    const creator = newCreator();
    openDesigner(creator);
    act(() => {
      creator.activeTab = json;
    });
    creator.onActiveTabChanging.add((_, options) => {
      options.allow = false;
    });

    // Act
    act(() => togglePreview(creator));

    // Assert
    expect(creator.activeTab).toBe(json);
    expect(window.location.search).toBe("?tab=json");
  });

  it.each(["?tab=test", "?tab=preview&q=a%20b"])(
    "adds no step for a link that already names Preview (%s)",
    (search) => {
      // Arrange
      window.history.replaceState(null, "", `/forms/1/design${search}`);
      searchParams = new URLSearchParams(search);
      const creator = newCreator();
      const steps = window.history.length;
      const back = vi.spyOn(window.history, "back");

      // Act
      openDesigner(creator);
      const added = window.history.length - steps;
      act(() => togglePreview(creator));

      // Assert
      expect(added).toBe(0);
      expect(back).not.toHaveBeenCalled();
      expect(creator.activeTab).toBe(designer);
    },
  );

  it("still knows the way back after Forward into Preview and a rename", async () => {
    // Arrange
    const creator = newCreator();
    const { rerender } = openDesigner(creator);
    act(() => {
      creator.activeTab = logic;
    });
    act(() => togglePreview(creator));
    follow(rerender);
    for (const move of ["back", "forward"] as const) {
      const moved = wentBack();
      window.history[move]();
      await moved;
      follow(rerender);
    }
    // As Next does after a rename or a publish.
    window.history.replaceState(null, "", window.location.href);

    // Act
    const back = wentBack();
    act(() => togglePreview(creator));
    await back;

    // Assert
    expect(creator.activeTab).toBe(logic);
  });

  it("still knows the way back after a rename, Back and Forward", async () => {
    // Arrange
    const creator = newCreator();
    const { rerender } = openDesigner(creator);
    act(() => {
      creator.activeTab = logic;
    });
    act(() => togglePreview(creator));
    follow(rerender);
    window.history.replaceState(null, "", window.location.href);
    for (const move of ["back", "forward"] as const) {
      const moved = wentBack();
      window.history[move]();
      await moved;
      follow(rerender);
    }

    // Act
    const back = wentBack();
    act(() => togglePreview(creator));
    await back;

    // Assert
    expect(creator.activeTab).toBe(logic);
  });

  it("opens Designer after a rename in a browser without the Navigation API", () => {
    // Arrange
    vi.stubGlobal("navigation", undefined);
    const creator = newCreator();
    const { rerender } = openDesigner(creator);
    act(() => togglePreview(creator));
    follow(rerender);
    window.history.replaceState(null, "", window.location.href);
    const back = vi.spyOn(window.history, "back");

    // Act
    act(() => togglePreview(creator));

    // Assert
    expect(back).not.toHaveBeenCalled();
    expect(creator.activeTab).toBe(designer);
  });

  /** What Next keeps in an entry to show the page again. */
  const TREE = "__PRIVATE_NEXTJS_INTERNALS_TREE";
  const restoredState = (state: object) => {
    const event = new PopStateEvent("popstate", { state });
    keepShownPageTree(event);
    return event.state;
  };

  it("has Next show the open page again when a move stays on it, so nothing is read", () => {
    // Arrange
    const { unmount } = openDesigner(newCreator());

    // Act
    const whileOpen = restoredState({ __NA: true, [TREE]: {} });
    unmount();
    const afterLeaving = restoredState({ __NA: true, [TREE]: {} });

    // Assert
    expect(whileOpen).toEqual({ __NA: true });
    expect(afterLeaving).toEqual({ __NA: true, [TREE]: {} });
  });

  it("leaves the entry of another page as it is", () => {
    // Arrange
    openDesigner(newCreator());
    window.history.pushState(null, "", "/forms/2/design");

    // Act
    const state = restoredState({ __NA: true, [TREE]: {} });

    // Assert
    expect(state).toEqual({ __NA: true, [TREE]: {} });
  });

  it("takes the focus off a field before Back switches the tab, so the Creator takes its text", async () => {
    // Arrange
    const creator = newCreator();
    const { rerender } = openDesigner(creator);
    act(() => togglePreview(creator));
    follow(rerender);
    const root = document.createElement("div");
    root.className = "svc-creator";
    const field = root.appendChild(document.createElement("textarea"));
    document.body.appendChild(root);
    onTestFinished(() => root.remove());
    let tabOnBlur: string | undefined;
    field.addEventListener("blur", () => (tabOnBlur = creator.activeTab));
    field.focus();

    // Act
    const back = wentBack();
    window.history.back();
    await back;

    // Assert
    expect(tabOnBlur).toBe(preview);
    expect(creator.activeTab).toBe(designer);
  });

  /** A seeded order of events, so a failure can be run again. */
  const randomFrom = (seed: number) => () => {
    seed = (seed * 48271) % 2147483647;
    return seed / 2147483647;
  };
  const sleep = (ms: number) =>
    new Promise<void>((resolve) => setTimeout(resolve, ms));
  const settle = () => act(() => sleep(3));
  /** Waits for the move to arrive, however busy the machine; a browser with nowhere to go says nothing. */
  const move = (to: "back" | "forward") =>
    act(async () => {
      const moved = wentBack();
      window.history[to]();
      await Promise.race([moved, sleep(50)]);
    });

  it.each([1, 2, 3])(
    "closes Preview by its button without leaving the page, whatever came before (seed %i)",
    async (seed) => {
      // Arrange
      const random = randomFrom(seed);
      const pick = <T>(values: T[]) =>
        values[Math.floor(random() * values.length)];
      const failures: string[] = [];

      for (let round = 0; round < 100; round++) {
        window.history.pushState(null, "", "/before");
        const search = pick(["", "?tab=test", "?tab=preview"]);
        window.history.pushState(null, "", `/forms/1/design${search}`);
        searchParams = new URLSearchParams(search);
        const creator = newCreator();
        let isRefusing = false;
        // As broken JSON text or an unfinished rule does; Preview itself lets go.
        creator.onActiveTabChanging.add((_, options) => {
          if (isRefusing && creator.activeTab === logic) options.allow = false;
        });
        const { rerender, unmount } = openDesigner(creator);
        const events: string[] = [search];

        // Act
        for (let step = 0; step < 10; step++) {
          const event = pick([
            "button",
            "button",
            "designer",
            "logic",
            "back",
            "forward",
            "refuse",
            "rewrite",
          ]);
          events.push(event);
          const wasPreview = creator.activeTab === preview;
          if (event === "button") act(() => togglePreview(creator));
          else if (event === "designer" || event === "logic")
            act(() => {
              creator.activeTab = event === "logic" ? logic : designer;
            });
          else if (event === "back") await move("back");
          else if (event === "forward") await move("forward");
          else if (event === "refuse") isRefusing = !isRefusing;
          // As Next does after a rename or a publish.
          else window.history.replaceState(null, "", window.location.href);
          await settle();

          // Assert: only the author's own Back leaves the page.
          if (window.location.pathname !== "/forms/1/design") {
            if (event !== "back") {
              failures.push(events.join(" "));
              break;
            }
            await move("forward");
          }
          follow(rerender);
          if (
            event === "button" &&
            wasPreview &&
            creator.activeTab === preview
          ) {
            failures.push(events.join(" "));
            break;
          }
        }
        unmount();
        if (failures.length) break;
      }

      expect(failures).toEqual([]);
    },
    60_000,
  );
});
