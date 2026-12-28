import { act, fireEvent, render, screen } from "@testing-library/react";
import { useRef } from "react";
import { vi } from "vitest";
import type { FormDraft } from "@/lib/endatix-api/forms/draft-types";
import type {
  FormPublication,
  PublicationFinding,
} from "@/lib/endatix-api/forms/publication-types";
import type { DraftChanges } from "../../draft-changes";
import {
  readPublicationAction,
  startPublicationAction,
} from "../../publication.action";
import { usePublishForm } from "../../use-publish-form";
import { PublishDialog } from "../publish-dialog";

export const start = vi.mocked(startPublicationAction);
export const read = vi.mocked(readPublicationAction);
/** Answers the lookup of a publication that is already running. */
export const findRunning = vi.fn<() => Promise<FormPublication | null>>();
/** Answers the check run that starts when the dialog opens, and every later read of it. */
export const checkRun =
  vi.fn<(init?: RequestInit) => Promise<FormPublication | null>>();
/** The version a save makes; `undefined` keeps the saved one. */
export const savedAs = vi.fn<() => string | undefined>();
export const fetched = vi.fn<(url: string) => Promise<Response>>();
export const questionLink =
  vi.fn<(address: string) => (() => void) | undefined>();

export const draftOf = (version: string) =>
  ({
    version,
    contentHash: "h",
    jsonData: "{}",
    recordsSinceSnapshot: 0,
    hasUnpublishedChanges: true,
  }) satisfies FormDraft;
export const run = (fields: Partial<FormPublication> = {}) =>
  ({
    id: "77",
    formId: "42",
    mode: "publish",
    status: "queued",
    requestedAt: "2026-12-22T10:00:00Z",
    draftVersion: "3",
    ...fields,
  }) as FormPublication;
export const live = (fields: Partial<FormPublication> = {}) =>
  run({
    status: "completed",
    committedAt: "2026-12-22T10:00:01Z",
    completedAt: "2026-12-22T10:00:02Z",
    definitionNumber: "5",
    outcome: "published",
    ...fields,
  });
export const finding = (key: string, question: string, fields = {}) =>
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
/** A check run that ended. */
export const checkedRun = (...findings: PublicationFinding[]) =>
  run({
    ...refused(...findings),
    id: "70",
    mode: "check",
    status: findings.length > 0 ? "refused" : "checked",
  });
export const refused = (...findings: PublicationFinding[]) =>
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

export const changed: DraftChanges = {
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
export const reply = (changes: unknown, version = "3") =>
  Response.json({ draft: { version }, changes });

export const owner = { formId: "42", scope: "designer" };

export function Host({
  version,
  isUnsaved,
}: Readonly<{ version: string; isUnsaved: boolean }>) {
  const saved = draftOf(version);
  const latest = useRef<FormDraft>(saved);
  const isShown = useRef(false);
  const publishing = usePublishForm({
    owner,
    latest,
    save: async () => {
      const version = savedAs();
      if (version) latest.current = draftOf(version);
      return true;
    },
    hold: () => {},
    release: () => {},
    isUnsaved,
    awaitsFirstPublish: false,
    opened: saved,
    head: saved,
    isShown,
    isPaused: false,
    onStale: () => {},
    onEnded: async () => {},
    readAgain: async () => saved,
    onHubUpdated: () => {},
  });
  return (
    <>
      <button onClick={publishing.open}>Open</button>
      <PublishDialog
        owner={owner}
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
export const press = (name: string | RegExp) =>
  act(async () => {
    fireEvent.click(screen.getByRole("button", { name }));
  });
export async function open({ version = "3", isUnsaved = false } = {}) {
  const view = render(<Host version={version} isUnsaved={isUnsaved} />);
  await press("Open");
  return (next: string) =>
    view.rerender(<Host version={next} isUnsaved={isUnsaved} />);
}
export const noteField = () => screen.getByRole("textbox", { name: /^Note/ });
export const typeNote = (value: string) =>
  fireEvent.change(noteField(), { target: { value } });
export const startedWith = () => start.mock.lastCall!;

/** Every mock answers as a form whose draft publishes without problems. */
export function answerWell() {
  vi.resetAllMocks();
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    if (url.endsWith("/running-publication"))
      return Response.json(await findRunning());
    if (!url.includes("/check-run")) return fetched(url);
    const checked = await checkRun(init).catch((refusal: Response) => refusal);
    if (checked instanceof Response) return checked;
    return Response.json(checked, { status: checked ? 200 : 503 });
  });
  checkRun.mockResolvedValue(checkedRun());
  fetched.mockImplementation(async () => reply(changed));
  findRunning.mockResolvedValue(null);
  start.mockResolvedValue({ kind: "run", run: run() });
  read.mockResolvedValue({ kind: "run", run: live() });
}
