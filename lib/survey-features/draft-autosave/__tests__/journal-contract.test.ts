// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { SurveyCreatorModel } from "survey-creator-core";
import {
  JournalOp,
  type IJournalRecord,
} from "survey-creator-core/collaboration";
import { canonicalSurvey } from "@endatix/survey-journal/hash";
import { replaySegment } from "@endatix/survey-journal/replay";
import { attachCreatorJournal, type CreatorJournal } from "../creator-journal";
import { base, editor } from "./draft-editor-fixture";
import type { DraftWrite } from "../controller";

const creators: SurveyCreatorModel[] = [];

afterEach(() => {
  vi.unstubAllGlobals();
  for (const creator of creators.splice(0)) creator.dispose();
});

function canvas(creator: SurveyCreatorModel) {
  return {
    show: (jsonData: string) => {
      creator.JSON = JSON.parse(jsonData);
    },
  };
}

function designer() {
  const session = editor();
  const creator = new SurveyCreatorModel({});
  creators.push(creator);
  creator.JSON = JSON.parse(base.jsonData);
  let journal = attachCreatorJournal(
    creator,
    session.controller,
    canvas(creator),
  );
  session.ports.load.mockImplementation((jsonData: string) =>
    journal.load(jsonData),
  );
  const reattach = () => {
    journal.detach();
    journal = attachCreatorJournal(
      creator,
      session.controller,
      canvas(creator),
    );
    return journal;
  };
  return {
    ...session,
    creator,
    journal: (): CreatorJournal => journal,
    reattach,
  };
}

const savedAs = (request: DraftWrite) => ({
  kind: "saved" as const,
  head: {
    ...base,
    version: String(BigInt(request.version) + BigInt(1)),
    jsonData: request.jsonData,
  },
});
const records = (request: DraftWrite) =>
  request.batch!.records as unknown as IJournalRecord[];
const seqs = (request: DraftWrite) =>
  records(request).map((record) => record.seq);
const flushMicrotasks = () => new Promise<void>((done) => queueMicrotask(done));

describe("journal capture contract", () => {
  it("loads a newer server head without saving it, and later edits replay from that head", async () => {
    // Arrange
    const { controller, ports, creator } = designer();
    const head = {
      ...base,
      version: "9007199254741000",
      contentHash: "server",
      jsonData: JSON.stringify({ title: "Server" }),
    };
    ports.send.mockImplementation(async (request) => savedAs(request));

    // Act
    await controller.refreshPublishedHead(head);
    await flushMicrotasks();
    const workAfterLoad = controller.hasLocalWork;
    creator.survey.title = "Mine";
    await flushMicrotasks();
    await controller.flush();

    // Assert
    expect(ports.load).toHaveBeenCalledWith(head.jsonData, "refresh");
    const [request] = ports.send.mock.calls.map(([sent]) => sent);
    expect(ports.send).toHaveBeenCalledOnce();
    expect(workAfterLoad).toBe(false);
    expect(request.version).toBe(head.version);
    expect(records(request).map((record) => record.op)).toEqual([
      JournalOp.PropertyChanged,
    ]);
    expect(
      canonicalSurvey(replaySegment(head.jsonData, records(request))),
    ).toBe(canonicalSurvey(JSON.stringify(creator.JSON)));
  });

  it("continues seqs from the stored queue when the designer attaches again after a full save", async () => {
    // Arrange
    const { controller, ports, creator, reattach } = designer();
    ports.send.mockImplementation(async (request) => savedAs(request));
    creator.survey.title = "First";
    await flushMicrotasks();
    await controller.flush();

    // Act
    reattach();
    creator.survey.title = "Second";
    await flushMicrotasks();
    await controller.flush();

    // Assert
    const [first, second] = ports.send.mock.calls.map(([sent]) => sent);
    expect(controller.hasLocalWork).toBe(false);
    expect(seqs(first)).toEqual([1]);
    expect(seqs(second)).toEqual([2]);
  });

  it("saves several questions added in one undo step as a quick edit", async () => {
    // Arrange
    const { controller, ports, creator } = designer();
    ports.send.mockImplementation(async (request) => savedAs(request));

    // Act
    creator.startUndoRedoTransaction("add questions");
    for (let i = 0; i < 3; i++) creator.clickToolboxItem({ type: "text" });
    creator.stopUndoRedoTransaction();
    await flushMicrotasks();
    await controller.flush();

    // Assert
    const [request] = ports.send.mock.calls.map(([sent]) => sent);
    expect(ports.change.mock.lastCall?.[0].status).not.toBe("recovery");
    expect(seqs(request)).toEqual([1, 2, 3]);
    expect(
      canonicalSurvey(replaySegment(base.jsonData, records(request))),
    ).toBe(canonicalSurvey(JSON.stringify(creator.JSON)));
  });

  it("queues a JSON tab apply once, as a full snapshot", async () => {
    // Arrange
    const { controller, ports, creator, stored } = designer();
    const typed = {
      pages: [{ name: "p", elements: [{ type: "text", name: "typed" }] }],
    };

    // Act
    creator.JSON = typed;
    creator.setModified({ type: "JSON_EDITOR" });
    await flushMicrotasks();
    controller.recordJsonInput(
      JSON.stringify(creator.JSON),
      JSON.stringify(creator.JSON),
    );
    await controller.close();

    // Assert
    expect(stored().edits).toHaveLength(1);
    expect(stored().edits[0].records.map((record) => record.op)).toEqual([
      JournalOp.FullSnapshot,
    ]);
    expect(ports.send).not.toHaveBeenCalled();
  });
});

describe("JSON tab typing", () => {
  it("does not save twice when the typed document is applied to the designer afterwards", async () => {
    // Arrange
    const { controller, creator, stored } = designer();
    const typed = {
      pages: [{ name: "p", elements: [{ type: "text", name: "typed" }] }],
    };
    creator.JSON = typed;
    const document = JSON.stringify(creator.JSON);

    // Act
    controller.recordJsonInput(document, document);
    creator.setModified({ type: "JSON_EDITOR" });
    await flushMicrotasks();
    await controller.close();

    // Assert
    expect(stored().edits).toHaveLength(1);
    expect(stored().edits[0].records).toEqual([]);
  });
});

describe("records keyed by seq", () => {
  it("never revises a record once it was delivered", async () => {
    // Arrange
    const { controller, stored } = editor();
    const delivered = {
      seq: 1,
      op: JournalOp.PropertyChanged,
      payload: { target: "/title", value: "first" },
    };
    const rewritten = {
      ...delivered,
      payload: { target: "/title", value: "rewritten" },
    };

    // Act
    controller.edit('{"title":"first"}', [delivered]);
    controller.edit('{"title":"first"}', [rewritten]);
    await controller.close();

    // Assert
    expect(stored().edits[0].records).toEqual([delivered]);
  });

  it("ignores a redelivered seq and keeps the new ones", async () => {
    // Arrange
    const { controller, stored } = editor();
    const first = {
      seq: 1,
      op: JournalOp.PropertyChanged,
      payload: { target: "/title", value: "a" },
    };
    const second = {
      seq: 2,
      op: JournalOp.PropertyChanged,
      payload: { target: "/title", value: "b" },
    };

    // Act
    controller.edit('{"title":"a"}', [first]);
    controller.edit('{"title":"a"}', [first]);
    controller.edit('{"title":"b"}', [first, second]);
    await controller.close();

    // Assert
    expect(stored().edits).toHaveLength(1);
    expect(stored().edits[0].records.map((record) => record.seq)).toEqual([
      1, 2,
    ]);
    expect(stored().lastSeq).toBe(2);
  });
});

describe("insecure connection", () => {
  it("reports the HTTPS message as a save failure and keeps the queue for a retry", async () => {
    // Arrange
    const { controller, ports, stored, creator } = designer();
    ports.send.mockImplementation(async (request) => savedAs(request));
    const subtle = globalThis.crypto.subtle;
    vi.stubGlobal("crypto", {});

    // Act
    creator.survey.title = "x";
    await flushMicrotasks();
    await controller.flush();
    const failure = ports.change.mock.lastCall?.[0];
    const sentWhileInsecure = ports.send.mock.calls.length;
    const keptWhileInsecure = stored().edits.length;
    vi.stubGlobal("crypto", { subtle });
    await controller.resume();

    // Assert
    expect(failure).toMatchObject({
      status: "error",
      message: "Saving drafts needs a secure connection (HTTPS or localhost).",
    });
    expect(sentWhileInsecure).toBe(0);
    expect(keptWhileInsecure).toBe(1);
    expect(ports.send).toHaveBeenCalledOnce();
    expect(stored().edits).toEqual([]);
    expect(ports.change.mock.lastCall?.[0].status).toBe("saved");
  });
});

describe("absorbed snapshots", () => {
  it("still queues a snapshot that arrives with another record, even for the same document", async () => {
    // Arrange
    const { controller, stored } = editor();
    const target = {
      lastSeq: 0,
      localDocument: controller.localDocument,
      edit: controller.edit.bind(controller),
    };
    const creator = new SurveyCreatorModel({});
    creators.push(creator);
    creator.JSON = JSON.parse(base.jsonData);
    const journal = attachCreatorJournal(creator, target, canvas(creator));

    // Act
    creator.survey.title = "Changed";
    journal.load(base.jsonData);
    journal.detach();
    await controller.close();

    // Assert
    expect(stored().edits[0].records.map((record) => record.op)).toEqual([
      JournalOp.PropertyChanged,
      JournalOp.FullSnapshot,
    ]);
  });
});

describe("hashing failures", () => {
  it("sends a journal that cannot be hashed for another reason to recovery", async () => {
    // Arrange
    const { controller, ports } = editor();
    const record = {
      seq: 1,
      op: JournalOp.PropertyChanged,
      payload: { target: "/title", value: "x" },
    };

    // Act
    controller.edit("not json", [record]);
    await controller.flush();

    // Assert
    expect(ports.change.mock.lastCall?.[0].status).toBe("recovery");
    expect(ports.send).not.toHaveBeenCalled();
  });
});

describe("paused canvas edits", () => {
  it("keeps what the canvas took during a conflict after Keep mine, and the next batch replays", async () => {
    // Arrange
    const { controller, ports, creator, status } = designer();
    const peer = { ...base, version: "9007199254740999", contentHash: "peer" };
    ports.send
      .mockResolvedValueOnce({ kind: "stale", head: peer })
      .mockImplementation(async (request) => savedAs(request));
    creator.survey.title = "Mine";
    await flushMicrotasks();
    await controller.flush();

    // Act
    creator.survey.description = "During the conflict";
    await flushMicrotasks();
    await controller.resolve(true);
    const kept = controller.savedHead.jsonData;
    creator.survey.title = "After";
    await flushMicrotasks();
    await controller.flush();

    // Assert
    expect(status()).toBe("saved");
    expect(JSON.parse(kept).description).toBe("During the conflict");
    const last = ports.send.mock.lastCall![0];
    expect(canonicalSurvey(replaySegment(kept, records(last)))).toBe(
      canonicalSurvey(JSON.stringify(creator.JSON)),
    );
    expect(creator.JSON).toMatchObject({
      title: "After",
      description: "During the conflict",
    });
  });
});

describe("canvas loader", () => {
  it("shows a loaded document through the host's loader", () => {
    const { controller } = editor();
    const creator = new SurveyCreatorModel({});
    creators.push(creator);
    const show = vi.fn();
    const journal = attachCreatorJournal(creator, controller, { show });
    journal.load(base.jsonData);
    journal.detach();
    expect(show).toHaveBeenCalledExactlyOnceWith(base.jsonData);
  });
});
