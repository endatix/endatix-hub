import {
  act,
  configure,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { useRef } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FormDraft } from "@/lib/endatix-api/forms/draft-types";
import type {
  FormPublication,
  PublicationFinding,
} from "@/lib/endatix-api/forms/publication-types";
import type { DraftChanges } from "../../draft-changes";
import {
  readPublicationAction,
  startPublicationAction,
  type StartReply,
} from "../../publication.action";
import { usePublishForm } from "../../use-publish-form";
import { PublishDialog } from "../publish-dialog";

vi.mock("../../publication.action", () => ({
  startPublicationAction: vi.fn(),
  readPublicationAction: vi.fn(),
}));
vi.mock("@/components/ui/toast", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

const start = vi.mocked(startPublicationAction);
const read = vi.mocked(readPublicationAction);
/** Answers the lookup of a publication that is already running. */
const findRunning = vi.fn<() => Promise<FormPublication | null>>();
const fetched = vi.fn<(url: string) => Promise<Response>>();
const questionLink = vi.fn<(address: string) => (() => void) | undefined>();

const draftOf = (version: string) =>
  ({
    version,
    contentHash: "h",
    jsonData: "{}",
    recordsSinceSnapshot: 0,
    hasUnpublishedChanges: true,
  }) satisfies FormDraft;
const run = (fields: Partial<FormPublication> = {}) =>
  ({
    id: "77",
    formId: "42",
    mode: "publish",
    status: "queued",
    requestedAt: "2026-12-22T10:00:00Z",
    draftVersion: "3",
    ...fields,
  }) as FormPublication;
const live = (fields: Partial<FormPublication> = {}) =>
  run({
    status: "completed",
    committedAt: "2026-12-22T10:00:01Z",
    completedAt: "2026-12-22T10:00:02Z",
    definitionNumber: "5",
    outcome: "published",
    ...fields,
  });
const finding = (key: string, question: string, fields = {}) =>
  ({
    key,
    code: "logic/unknown-name",
    severity: "warning",
    blocking: false,
    requiresAck: true,
    message: "The logic names a question that does not exist.",
    path: { element: `/pages/name:p/elements/name:${question}` },
    origin: "server",
    reviewToken: `token-${key}`,
    ...fields,
  }) as PublicationFinding;
const refused = (...findings: PublicationFinding[]) =>
  run({
    status: "refused",
    completedAt: "2026-12-22T10:00:02Z",
    findings: {
      draftVersion: "3",
      contentHash: "h",
      outcome: "warn",
      findings,
    },
  });

const changed: DraftChanges = {
  publishedNumber: 4,
  isListed: true,
  total: 2,
  shown: 2,
  pages: [
    {
      key: "name:p",
      title: "Start",
      rows: [
        {
          key: "changed /pages/name:p/elements/name:city/title",
          kind: "changed",
          subject: "City",
          property: "title",
          before: "City",
          after: "Town",
        },
        {
          key: "removed /pages/name:p/elements/name:country",
          kind: "removed",
          subject: "Country",
        },
      ],
    },
  ],
};
const reply = (changes: unknown, version = "3") =>
  Response.json({ draft: { version }, changes });

function Host({
  version,
  isUnsaved,
}: Readonly<{ version: string; isUnsaved: boolean }>) {
  const saved = draftOf(version);
  const latest = useRef<FormDraft>(saved);
  const isShown = useRef(false);
  const publishing = usePublishForm({
    formId: "42",
    latest,
    save: async () => true,
    hold: () => {},
    release: () => {},
    isUnsaved,
    isShown,
    isPaused: false,
    onStale: () => {},
    onEnded: async () => {},
    onHubUpdated: () => {},
  });
  return (
    <>
      <button onClick={publishing.open}>Open</button>
      <PublishDialog
        formId="42"
        publishing={publishing}
        hasUnsavedChanges={isUnsaved}
        isThemeUnsaved={false}
        savedDraft={saved}
        hasUnpublishedChanges
        questionLinks={() => questionLink}
      />
    </>
  );
}
const press = (name: string | RegExp) =>
  act(async () => {
    fireEvent.click(screen.getByRole("button", { name }));
  });
async function open({ version = "3", isUnsaved = false } = {}) {
  const view = render(<Host version={version} isUnsaved={isUnsaved} />);
  await press("Open");
  return (next: string) =>
    view.rerender(<Host version={next} isUnsaved={isUnsaved} />);
}
const noteField = () => screen.getByRole("textbox", { name: /^Note/ });
const typeNote = (value: string) =>
  fireEvent.change(noteField(), { target: { value } });
const startedWith = () => start.mock.lastCall!;

configure({ asyncUtilTimeout: 6000 });
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal("fetch", async (url: string) =>
    url.endsWith("/running-publication")
      ? Response.json(await findRunning())
      : fetched(url),
  );
  fetched.mockImplementation(async () => reply(changed));
  findRunning.mockResolvedValue(null);
  start.mockResolvedValue({ kind: "run", run: run() });
  read.mockResolvedValue({ kind: "run", run: live() });
});

describe("what changed", () => {
  const summary = () =>
    screen.findByRole("button", { name: /What changed since v4/ });

  it("counts the changes, and lists them by page when asked", async () => {
    // Arrange
    await open();

    // Act
    const trigger = await summary();
    expect(trigger.textContent).toContain("2 changes");
    expect(screen.queryByText("Country")).toBeNull();
    fireEvent.click(trigger);

    // Assert
    const list = screen.getByRole("region", { name: "Changes" });
    expect(within(list).getByRole("heading", { name: "Start" })).toBeTruthy();
    const [title, removed] = within(list).getAllByRole("listitem");
    expect(title.textContent).toMatch(/Changed.*City.*title.*City.*Town/);
    expect(removed.textContent).toMatch(/Removed.*Country/);
  });

  it.each<[string, () => Promise<Response>]>([
    ["is slow", () => new Promise(() => {})],
    ["fails", async () => Response.json({ detail: "No." }, { status: 502 })],
    ["cannot be reached", () => Promise.reject(new Error("offline"))],
  ])("does not hold up Publish when it %s", async (_, answer) => {
    // Arrange
    fetched.mockImplementation(answer);
    await open();

    // Act
    await press("Publish");

    // Assert
    await waitFor(() => expect(start).toHaveBeenCalledOnce());
  });

  it("offers to load it again after a failure", async () => {
    // Arrange
    fetched.mockResolvedValueOnce(
      Response.json({ detail: "Could not load the changes." }, { status: 502 }),
    );
    await open();
    await screen.findByText("Could not load the changes.");

    // Act
    await press("Load again");

    // Assert
    expect((await summary()).textContent).toContain("2 changes");
  });

  it("says that a first version has nothing to compare with, and publishes", async () => {
    // Arrange
    fetched.mockImplementation(async () =>
      reply({ ...changed, publishedNumber: null, total: 0, pages: [] }),
    );
    await open();
    await screen.findByText(/first version/);

    // Act
    await press("Publish");

    // Assert
    await waitFor(() => expect(start).toHaveBeenCalledOnce());
    expect(screen.queryByText(/vnull/)).toBeNull();
  });

  it("publishes a new form that has no changes", async () => {
    // Arrange
    fetched.mockImplementation(async () =>
      reply({ ...changed, total: 0, shown: 0, pages: [] }),
    );
    await open();
    await screen.findByText(/No changes/);

    // Act
    await press("Publish");

    // Assert
    await waitFor(() => expect(start).toHaveBeenCalledOnce());
  });

  it.each([
    ["no changes", { ...changed, total: 0, shown: 0, pages: [] }],
    [
      "a first version",
      { ...changed, publishedNumber: null, total: 0, pages: [] },
    ],
  ])("says when %s is about another draft", async (_, changes) => {
    // Arrange
    fetched.mockImplementation(async () => reply(changes, "9"));

    // Act
    await open();

    // Assert
    expect(await screen.findByText(/saved elsewhere/)).toBeTruthy();
  });

  it("does not count changes that cannot be listed", async () => {
    // Arrange
    fetched.mockImplementation(async () =>
      reply({ ...changed, isListed: false, total: 1, pages: [] }),
    );

    // Act
    await open();

    // Assert
    const trigger = await summary();
    expect(trigger.textContent).not.toContain("1 change");
    fireEvent.click(trigger);
    expect(screen.getByText(/can't be listed/)).toBeTruthy();
  });

  it("says how many of a large draft's changes it shows", async () => {
    // Arrange
    fetched.mockImplementation(async () =>
      reply({ ...changed, total: 1477, shown: 200 }),
    );
    await open();

    // Act
    fireEvent.click(await summary());

    // Assert
    expect(screen.getByText(/first 200 of 1,477 changes/)).toBeTruthy();
  });

  it("says that unsaved edits are not in the list", async () => {
    // Arrange
    await open({ isUnsaved: true });

    // Act
    fireEvent.click(await summary());

    // Assert
    expect(
      screen.getByText(/unsaved changes are not in this list/),
    ).toBeTruthy();
  });

  it("reads again when a later save lands", async () => {
    // Arrange
    const save = await open();
    await summary();
    fetched.mockImplementation(async () =>
      reply({ ...changed, total: 3 }, "4"),
    );

    // Act
    save("4");

    // Assert
    await waitFor(async () =>
      expect((await summary()).textContent).toContain("3 changes"),
    );
  });

  it("stays open on the JSON when a later save lands", async () => {
    // Arrange
    const save = await open();
    fireEvent.click(await summary());
    fetched.mockImplementation(async (url) =>
      url.endsWith("json")
        ? reply({ hunks: [], isCut: false }, "4")
        : reply(changed, "4"),
    );
    await press("Show JSON");

    // Act
    save("4");

    // Assert
    await screen.findByRole("region", { name: "JSON changes" });
    expect(screen.getByRole("button", { name: "Show the list" })).toBeTruthy();
  });

  it("reads once more, then says so, when the list is of another draft than the one asked about", async () => {
    // Arrange
    fetched.mockImplementation(async () => reply(changed, "9"));

    // Act
    await open();

    // Assert
    await screen.findByText(/saved elsewhere/);
    expect(fetched).toHaveBeenCalledTimes(2);
  });

  it("shows the JSON as a second step", async () => {
    // Arrange
    await open();
    fireEvent.click(await summary());
    const lines = ['-  "title": "City"', '+  "title": "Town"'];
    const hunk = { oldStart: 1, oldLines: 1, newStart: 1, newLines: 1, lines };
    fetched.mockImplementation(async () =>
      reply({ hunks: [hunk], isCut: false }),
    );

    // Act
    await press("Show JSON");

    // Assert
    const json = await screen.findByRole("region", { name: "JSON changes" });
    expect(json.textContent).toContain('+  "title": "Town"');
  });
});

describe("the note", () => {
  it("goes with the publish and is on the receipt with the time", async () => {
    // Arrange
    await open();
    typeNote("  Shorter intro ");

    // Act
    await press("Publish");

    // Assert
    const receipt = await screen.findByRole("dialog", { name: "v5 is live" });
    expect(startedWith()[3]).toBe("Shorter intro");
    expect(receipt.textContent).toContain("Shorter intro");
    expect(receipt.textContent).toContain("Dec 22, 2026");
  });

  it("is kept through Publish anyway, and is gone for the next version", async () => {
    // Arrange
    read.mockResolvedValueOnce({
      kind: "run",
      run: refused(finding("a", "q")),
    });
    await open();
    typeNote("Keep me");
    await press("Publish");
    fireEvent.click(await screen.findByRole("checkbox"));

    // Act
    await press("Publish anyway");

    // Assert
    await screen.findByRole("dialog", { name: "v5 is live" });
    expect(start.mock.calls.map(([, , , note]) => note)).toEqual([
      "Keep me",
      "Keep me",
    ]);
    await press("Done");
    await press("Open");
    expect(noteField()).toHaveProperty("value", "");
  });

  it.each<[string, StartReply, FormPublication]>([
    ["another start made the version", { kind: "running", id: "77" }, live()],
    [
      "the draft was live already",
      { kind: "run", run: run() },
      live({ outcome: "unchanged" }),
    ],
  ])("is not shown as saved when %s", async (_, started, ended) => {
    // Arrange
    start.mockResolvedValue(started);
    read.mockResolvedValue({ kind: "run", run: ended });
    await open();
    typeNote("Mine");

    // Act
    await press("Publish");

    // Assert
    const receipt = await screen.findByRole("dialog", { name: "v5 is live" });
    expect(receipt.textContent).toContain("Your note may not be saved");
    await press("Done");
    await press("Open");
    expect(noteField()).toHaveProperty("value", "Mine");
  });
});

describe("the findings", () => {
  const twice = refused(finding("a", "city"), finding("b", "town"));

  it("asks once for the same warning in many places, and proves each", async () => {
    // Arrange
    read.mockResolvedValueOnce({ kind: "run", run: twice });
    await open();
    await press("Publish");
    const box = await screen.findByRole("checkbox");
    expect(screen.getByText(/Question city/)).toBeTruthy();
    expect(screen.getByText(/Question town/)).toBeTruthy();

    // Act
    fireEvent.click(box);
    await press("Publish anyway");

    // Assert
    expect(startedWith()[2]).toEqual([
      { key: "a", reviewToken: "token-a" },
      { key: "b", reviewToken: "token-b" },
    ]);
  });

  it("goes to the question once the dialog has closed, where the canvas has it", async () => {
    // Arrange
    const goTo = vi.fn();
    questionLink.mockImplementation((address) =>
      address.endsWith("name:town") ? goTo : undefined,
    );
    read.mockResolvedValueOnce({ kind: "run", run: twice });
    await open();
    await press("Publish");
    await screen.findByRole("checkbox");
    expect(
      screen.getAllByRole("button", { name: /Go to question/ }),
    ).toHaveLength(1);

    // Act
    await press(/Go to question/);

    // Assert
    await waitFor(() => expect(goTo).toHaveBeenCalledOnce());
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("a publish that is already running", () => {
  it("is followed when the dialog opens", async () => {
    // Arrange
    findRunning.mockResolvedValue(run({ status: "committing" }));

    // Act
    await open();

    // Assert
    expect((await screen.findByRole("status")).textContent).toBe("Publishing…");
    await screen.findByText("v5 is live");
    expect(read).toHaveBeenCalledWith("42", "77");
    expect(start).not.toHaveBeenCalled();
  });

  it("asks again when it held another draft", async () => {
    // Arrange
    findRunning.mockResolvedValueOnce(run({ draftVersion: "2" }));
    read.mockResolvedValue({ kind: "run", run: live({ draftVersion: "2" }) });
    await open();
    await screen.findByText(/from another save of the draft/);

    // Act
    await press("Publish");

    // Assert
    expect(start).not.toHaveBeenCalled();
    expect(screen.getByText("Publish this form?")).toBeTruthy();
  });

  it("does not take over a publish that was confirmed meanwhile", async () => {
    // Arrange
    let found = (_: FormPublication) => {};
    findRunning.mockReturnValue(new Promise((resolve) => (found = resolve)));
    await open();
    await press("Publish");

    // Act
    await act(async () => found(run({ id: "99" })));

    // Assert
    await screen.findByText("v5 is live");
    expect(read).toHaveBeenCalledExactlyOnceWith("42", "77");
  });

  it("does not open a dialog that was closed meanwhile", async () => {
    // Arrange
    let found = (_: FormPublication) => {};
    findRunning.mockReturnValue(new Promise((resolve) => (found = resolve)));
    await open();
    await press("Cancel");

    // Act
    await act(async () => found(run()));

    // Assert
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(read).not.toHaveBeenCalled();
  });

  it("does not take over the result of a publish that has ended", async () => {
    // Arrange
    let found = (_: FormPublication) => {};
    findRunning.mockReturnValueOnce(
      new Promise((resolve) => (found = resolve)),
    );
    await open();
    await press("Publish");
    await screen.findByText("v5 is live");

    // Act
    await act(async () => found(run({ id: "99" })));

    // Assert
    expect(screen.getByText("v5 is live")).toBeTruthy();
  });

  it("asks before its warnings can be accepted", async () => {
    // Arrange
    findRunning.mockResolvedValueOnce(run());
    read.mockResolvedValue({ kind: "run", run: refused(finding("a", "q")) });
    await open();
    await screen.findByText("Review before publishing");

    // Act
    expect(screen.queryByRole("button", { name: "Publish anyway" })).toBeNull();
    await press("Check again");

    // Assert
    expect(start).not.toHaveBeenCalled();
    expect(screen.getByText("Publish this form?")).toBeTruthy();
  });

  it.each([
    ["failed", run({ status: "failed", completedAt: "2026-12-22T10:00:02Z" })],
    ["held another draft", live({ draftVersion: "2" })],
  ])("does not open again after it was closed and %s", async (_, end) => {
    // Arrange
    findRunning.mockResolvedValueOnce(run());
    read.mockResolvedValue({ kind: "run", run: end });
    await open();
    await screen.findByText("Publishing the draft");
    await act(async () =>
      fireEvent.click(screen.getAllByRole("button", { name: "Close" })[0]),
    );

    // Act
    await waitFor(() => expect(read).toHaveBeenCalled(), { timeout: 5000 });
    await act(async () => {});

    // Assert
    expect(screen.queryByRole("dialog")).toBeNull();
    await press("Open");
    expect(screen.getByText("Publish this form?")).toBeTruthy();
  });

  it("says that unsaved edits are not in it", async () => {
    // Arrange
    findRunning.mockResolvedValueOnce(run());

    // Act
    await open({ isUnsaved: true });

    // Assert
    await screen.findByText("v5 is live");
    expect(screen.getByText(/unsaved changes are not in it/)).toBeTruthy();
  });

  it("does not matter when it cannot be read", async () => {
    // Arrange
    findRunning.mockRejectedValue(new Error("offline"));
    await open();

    // Act
    await press("Publish");

    // Assert
    expect(await screen.findByText("v5 is live")).toBeTruthy();
  });
});

describe("the progress", () => {
  it("does not take the second click of a double click for an answer", async () => {
    // Arrange
    findRunning.mockResolvedValueOnce(run());
    read.mockResolvedValue({ kind: "run", run: live({ draftVersion: "2" }) });
    await open();
    await screen.findByText("Your draft is not published yet");
    await press("Publish");

    // Act
    fireEvent.click(screen.getByRole("button", { name: "Publish" }), {
      detail: 2,
    });

    // Assert
    expect(start).not.toHaveBeenCalled();
    expect(screen.getByText("Publish this form?")).toBeTruthy();
  });

  it("stays open after a double click on Publish", async () => {
    // Arrange
    read.mockResolvedValue({ kind: "unknown" });
    await open();
    await press("Publish");

    // Act
    await act(async () => {
      fireEvent.pointerDown(document.body, { button: 0, pointerType: "mouse" });
      fireEvent.click(document.body);
    });
    fireEvent.click(screen.getAllByRole("button", { name: "Close" })[0], {
      detail: 2,
    });

    // Assert
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it.each<[FormPublication["status"], string]>([
    ["checking", "Checking the draft…"],
    ["committing", "Publishing…"],
    ["published", "Live. Finishing up…"],
  ])("says how far a %s run is", async (status, text) => {
    // Arrange
    start.mockResolvedValue({ kind: "run", run: run({ status }) });
    read.mockResolvedValue({ kind: "unknown" });
    await open();

    // Act
    await press("Publish");

    // Assert
    expect((await screen.findByRole("status")).textContent).toBe(text);
  });
});
