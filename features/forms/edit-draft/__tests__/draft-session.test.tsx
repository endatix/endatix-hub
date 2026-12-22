import { webcrypto } from "node:crypto";
import { performance as nodePerformance } from "node:perf_hooks";
import {
  act,
  cleanup,
  configure,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import {
  SurveyCreatorModel,
  type JsonEditorBaseModel,
} from "survey-creator-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FormDraft } from "@/lib/endatix-api/forms/draft-types";
import { Result } from "@/lib/result";
import {
  DraftAutosave,
  type DraftQueue,
} from "@/lib/survey-features/draft-autosave/controller";
import { openDraftStore } from "@/lib/survey-features/draft-autosave/idb-draft-store";
import {
  DesignSurveyProvider,
  useSurveyDesigner,
} from "@/lib/survey-features/designer/design-survey.context";
import { DraftSaveStatus } from "../draft-save-status";
import { DraftSessionProvider, useDraftSession } from "../draft-session";
import { readDraftHeadAction } from "../read-draft-head.action";
import { saveDraftAction } from "../save-draft.action";
import { settleDraft } from "../settle-draft";
import { useDraftAssistant } from "../use-draft-assistant";
import { useDraftCanvas } from "../use-draft-canvas";

vi.mock("../save-draft.action", () => ({ saveDraftAction: vi.fn() }));
vi.mock("../read-draft-head.action", () => ({ readDraftHeadAction: vi.fn() }));
vi.mock("@/lib/survey-features/draft-autosave/idb-draft-store", () => ({
  openDraftStore: vi.fn(),
}));
vi.mock("@/features/telemetry", () => ({
  TelemetryLogger: { error: vi.fn() },
}));

const survey = {
  pages: [{ name: "p", elements: [{ type: "text", name: "q" }] }],
};
const head: FormDraft = {
  version: "3",
  contentHash: "head",
  jsonData: JSON.stringify({ title: "Server", ...survey }),
  recordsSinceSnapshot: 0,
  hasUnpublishedChanges: false,
};
const draft = { formId: "42", scope: '["1","7","42"]', head };
const newer = {
  ...head,
  version: "8",
  contentHash: "theirs",
  jsonData: JSON.stringify({ title: "Theirs", ...survey }),
};
let creator: SurveyCreatorModel;
let device: DraftQueue | undefined;

const persist = vi.fn(async (queue: DraftQueue) => {
  device = structuredClone(queue);
});
const sent = () =>
  vi.mocked(saveDraftAction).mock.calls.map(([, , request]) => request);
const titles = () => sent().map(({ jsonData }) => JSON.parse(jsonData).title);

function Designer({ answer }: Readonly<{ answer?: object }>) {
  const session = useDraftSession()!;
  const designer = useSurveyDesigner();
  const readForPrompt = useDraftAssistant(answer);
  useDraftCanvas(creator);
  return (
    <>
      <DraftSaveStatus session={session} />
      <p>{designer.hasUnsavedChanges ? "Leaving asks" : "Leaving is free"}</p>
      <p>{session.controller.editingPaused ? "Paused" : "Editable"}</p>
      <button onClick={() => designer.setIsJsonModified(true)}>
        Type JSON
      </button>
      <button onClick={() => designer.setIsOnJsonTab(true)}>
        Open JSON tab
      </button>
      <button onClick={() => readForPrompt?.()}>Ask</button>
      <button onClick={() => void settleDraft(session.controller)}>
        Send now
      </button>
    </>
  );
}

const tree = (answer?: object) => (
  <DesignSurveyProvider>
    <DraftSessionProvider draft={draft}>
      <Designer answer={answer} />
    </DraftSessionProvider>
  </DesignSurveyProvider>
);

async function open(answer?: object) {
  const view = render(tree(answer));
  // The effect that shows the draft also starts recording; an edit before it would be lost.
  await waitFor(() => expect(creator.survey.title).toBeTruthy());
  return { answerWith: (next: object) => view.rerender(tree(next)) };
}

const press = (name: string) =>
  act(async () => {
    fireEvent.click(screen.getByRole("button", { name, hidden: true }));
  });
const retitle = (value: string) =>
  act(async () => {
    creator.survey.title = value;
  });

// A loaded CI runner can take longer than the default second.
configure({ asyncUtilTimeout: 5000 });

beforeEach(() => {
  device = undefined;
  // jsdom has no `crypto.subtle` or `performance.mark`, which each save uses.
  vi.stubGlobal("crypto", webcrypto);
  vi.stubGlobal("performance", nodePerformance);
  creator = new SurveyCreatorModel({ showJSONEditorTab: true });
  // Answers as the API does: the next version, and the save number it was sent.
  vi.mocked(saveDraftAction).mockImplementation(async (_, __, request) => {
    const version = String(Number(request.version) + 1);
    if (!request.batch)
      return {
        kind: "saved",
        head: {
          ...head,
          version,
          contentHash: version,
          jsonData: request.jsonData,
        },
      };
    const { saveNo } = request.batch;
    return {
      kind: "acknowledged",
      acknowledgement: {
        version,
        contentHash: version,
        saveNo,
        recordsSinceSnapshot: 1,
      },
    };
  });
  vi.mocked(readDraftHeadAction).mockResolvedValue(Result.success(head));
  vi.mocked(openDraftStore).mockImplementation(async () => ({
    key: "k",
    sessionId: "tab",
    release: vi.fn(),
    queue: device,
    persist,
  }));
});
afterEach(() => {
  cleanup();
  creator.dispose();
});

describe("saving", () => {
  it("opens on the draft without saving anything", async () => {
    // Act
    await open();
    await press("Send now");

    // Assert
    expect(creator.survey.title).toBe("Server");
    expect(screen.getByText("Saved")).toBeTruthy();
    expect(screen.getByText("Leaving is free")).toBeTruthy();
    expect(saveDraftAction).not.toHaveBeenCalled();
  });

  it("saves canvas edits in order, each on the version the last one was given", async () => {
    // Arrange
    await open();

    // Act
    await retitle("One");
    expect(screen.getByText("Saving…")).toBeTruthy();
    expect(screen.getByText("Leaving asks")).toBeTruthy();
    await press("Send now");
    await screen.findByText("Saved");
    await retitle("Two");
    await press("Send now");
    await screen.findByText("Saved");

    // Assert
    expect(
      sent().map((request) => [
        request.version,
        JSON.parse(request.jsonData).title,
      ]),
    ).toEqual([
      ["3", "One"],
      ["4", "Two"],
    ]);
    expect(vi.mocked(saveDraftAction).mock.lastCall).toMatchObject([
      "42",
      draft.scope,
      {},
    ]);
    expect(await screen.findByText("Leaving is free")).toBeTruthy();
  });

  it("saves a JSON tab edit when the author leaves the tab", async () => {
    // Arrange
    await open();

    // Act
    await act(async () => {
      creator.activeTab = "json";
      const { model } = creator.getPlugin("json") as unknown as {
        model: JsonEditorBaseModel;
      };
      model.isJSONChanged = true;
      model.text = JSON.stringify({ title: "From JSON", ...survey });
    });
    await press("Send now");
    const whileTyping = sent().length;
    await act(async () => {
      creator.activeTab = "designer";
    });
    await press("Send now");

    // Assert
    await waitFor(() => expect(titles()).toEqual(["From JSON"]));
    expect(whileTyping).toBe(0);
  });

  it("never says Saved while the JSON tab holds unapplied text", async () => {
    // Arrange
    await open();

    // Act
    await press("Type JSON");

    // Assert
    expect(screen.queryByText("Saved")).toBeNull();
    expect(
      screen.getByText("JSON edits save when you leave this tab"),
    ).toBeTruthy();
    expect(screen.getByText("Leaving asks")).toBeTruthy();
  });

  it("still saves to the server when this browser cannot store edits, and says they are not kept", async () => {
    // Arrange
    vi.mocked(openDraftStore).mockRejectedValue(new Error("IndexedDB is off"));
    await open();

    // Act
    await retitle("One");
    await press("Send now");

    // Assert
    await waitFor(() => expect(titles()).toEqual(["One"]));
    expect(await screen.findByText("Not kept on this device")).toBeTruthy();
    expect(screen.getByText("Leaving asks")).toBeTruthy();
  });
});

describe("interrupted work", () => {
  it("keeps edits when the session ends and saves them after sign-in", async () => {
    // Arrange
    await open();
    vi.mocked(saveDraftAction).mockResolvedValueOnce({
      kind: "auth",
      message: "Sign in.",
    });
    await retitle("Signed out edit");
    await press("Send now");
    expect(await screen.findByRole("link", { name: "Sign in" })).toBeTruthy();
    expect(device?.edits).toHaveLength(1);

    // Act
    await act(async () => {
      window.dispatchEvent(new Event("focus"));
    });

    // Assert
    expect(await screen.findByText("Saved")).toBeTruthy();
    expect(titles()).toEqual(["Signed out edit", "Signed out edit"]);
  });

  it("says what to do when autosave was turned off, and keeps the edits", async () => {
    // Arrange
    const message =
      "Autosave was turned off. Download your changes, then reload the designer.";
    await open();
    vi.mocked(saveDraftAction).mockResolvedValue({ kind: "error", message });

    // Act
    await retitle("Kept");
    await press("Send now");

    // Assert
    expect(await screen.findByText(`Not saved. ${message}`)).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Download my copy" }),
    ).toBeTruthy();
    expect(device?.edits).toHaveLength(1);
    expect(creator.survey.title).toBe("Kept");
  });

  it.each([
    ["Restore my changes", "Mine", ["Mine"]],
    ["Use server version", "Server", []],
  ])(
    "offers edits left by an earlier session: %s",
    async (choice, shown, saved) => {
      // Arrange
      const jsonData = JSON.stringify({ title: "Mine", ...survey });
      device = {
        ...DraftAutosave.empty(head),
        next: 2,
        edits: [{ saveNo: 1, jsonData, records: [] }],
      };
      await open();
      expect(
        screen.getByText("Unsaved changes found", { selector: "h2" }),
      ).toBeTruthy();
      expect(saveDraftAction).not.toHaveBeenCalled();

      // Act
      await press(choice);

      // Assert
      await waitFor(() => expect(screen.getByText("Saved")).toBeTruthy());
      expect(creator.survey.title).toBe(shown);
      expect(titles()).toEqual(saved);
    },
  );
});

describe("another editor saved", () => {
  async function conflict() {
    await open();
    vi.mocked(saveDraftAction).mockResolvedValueOnce({
      kind: "stale",
      head: newer,
    });
    vi.mocked(readDraftHeadAction).mockResolvedValue(Result.success(newer));
    await retitle("Mine");
    await press("Send now");
    await screen.findByText("This form changed elsewhere");
  }

  it.each([
    ["Keep mine", "Mine", ["Mine", "Mine"]],
    ["Load server version", "Theirs", ["Mine"]],
  ])("lets the author choose: %s", async (choice, shown, saved) => {
    // Arrange
    await conflict();

    // Act
    await press(choice);

    // Assert
    await waitFor(() => expect(screen.getByText("Saved")).toBeTruthy());
    expect(creator.survey.title).toBe(shown);
    expect(titles()).toEqual(saved);
    expect(screen.getByText("Editable")).toBeTruthy();
  });

  it("stays paused when the author closes the choice, and reopens it from the status", async () => {
    // Arrange
    await conflict();

    // Act
    await press("Close");

    // Assert
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText("Paused")).toBeTruthy();
    await press("Review");
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("keeps the choice open when the server version cannot be read", async () => {
    // Arrange
    await conflict();
    vi.mocked(readDraftHeadAction).mockRejectedValue(new Error("offline"));

    // Act
    await press("Load server version");

    // Assert
    expect((await screen.findByRole("alert")).textContent).toContain(
      "Your changes are kept",
    );
    expect(creator.survey.title).toBe("Mine");
  });

  it("shows their save when the author returns to the tab without edits of their own", async () => {
    // Arrange
    await open();
    vi.mocked(readDraftHeadAction).mockResolvedValue(Result.success(newer));

    // Act
    await act(async () => {
      window.dispatchEvent(new Event("focus"));
    });

    // Assert
    await waitFor(() => expect(creator.survey.title).toBe("Theirs"));
    await press("Send now");
    expect(saveDraftAction).not.toHaveBeenCalled();
  });

  it("leaves the canvas alone while the JSON tab is open", async () => {
    // Arrange
    await open();
    await press("Open JSON tab");
    vi.mocked(readDraftHeadAction).mockResolvedValue(Result.success(newer));

    // Act
    await act(async () => {
      window.dispatchEvent(new Event("focus"));
    });

    // Assert
    expect(readDraftHeadAction).toHaveBeenCalled();
    expect(creator.survey.title).toBe("Server");
  });
});

describe("the assistant", () => {
  const answer = { title: "Assistant", ...survey };

  it("does not put an earlier answer over the draft when the designer opens", async () => {
    // Act
    await open(answer);
    await press("Send now");

    // Assert
    expect(creator.survey.title).toBe("Server");
    expect(saveDraftAction).not.toHaveBeenCalled();
  });

  it("applies and saves an answer to the document it was asked about", async () => {
    // Arrange
    const { answerWith } = await open();
    await press("Ask");

    // Act
    await act(async () => answerWith(answer));
    await press("Send now");

    // Assert
    expect(creator.survey.title).toBe("Assistant");
    await waitFor(() => expect(titles()).toEqual(["Assistant"]));
  });

  it("drops a late answer when the canvas changed meanwhile", async () => {
    // Arrange
    const { answerWith } = await open();
    await press("Ask");
    await retitle("Edited");

    // Act
    await act(async () => answerWith(answer));
    await press("Send now");

    // Assert
    expect(creator.survey.title).toBe("Edited");
    await waitFor(() => expect(titles()).toEqual(["Edited"]));
  });

  it("ignores an answer that holds no survey", async () => {
    // Arrange
    const { answerWith } = await open();
    await press("Ask");

    // Act
    await act(async () => answerWith({}));

    // Assert
    expect(creator.survey.title).toBe("Server");
  });
});
