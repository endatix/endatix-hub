// @vitest-environment jsdom
import { writerHash } from "@endatix/survey-journal/hash";
import { promisifyRequest } from "idb-keyval";
import { beforeEach, describe, expect, it } from "vitest";
import type { FormDraft } from "@/lib/endatix-api/forms/draft-types";
import {
  device,
  freshDevice,
  page,
  scopeOf,
} from "@/lib/survey-features/draft-autosave/__tests__/copies";
import { openTabCopy } from "@/lib/survey-features/draft-autosave/draft-copies";
import type { TextSlot } from "@/lib/survey-features/draft-autosave/text-copies";
import { textKeeper, type TextKeeper } from "../text-keeper";

/*
 * The rule: text of the JSON tab that was kept stays on the device, and is either what the open tab
 * holds or offered, until the server has a later version of it or the author throws it away. It says
 * which draft it was typed on, also when another one is loaded over it.
 */

type Step =
  | "typeBroken"
  | "typeFine"
  | "pause"
  | "commit"
  | "serverHasIt"
  | "leaveTab"
  | "load"
  | "openNewest"
  | "openOldest"
  | "discardChanges"
  | "discardOffered"
  | "reload";

const STEPS: Step[] = [
  "typeBroken",
  "typeBroken",
  "typeFine",
  "pause",
  "pause",
  "commit",
  "serverHasIt",
  "leaveTab",
  "leaveTab",
  "load",
  "openNewest",
  "openOldest",
  "discardChanges",
  "discardOffered",
  "reload",
];

const head = {
  version: "3",
  contentHash: "c",
  jsonData: "{}",
} as unknown as FormDraft;

const check = (text: string) =>
  text.startsWith("broken") ? ("error" as const) : undefined;

type Text = { kept?: string };

/** What the author is owed, told without looking at the keeper. */
class Author {
  /** What the open JSON tab holds and has not handed over; `kept` is what the device must have. */
  tab?: Text & { text: string; isTyped: boolean; draft: string };
  /** The draft on screen. */
  draft = "{}";
  /** The draft each kept text was typed on. */
  readonly typedOn = new Map<string, string>();
  private loaded = 0;
  /** Kept texts that no tab holds. */
  left: string[] = [];
  /** Handed over, so it may go once the server has it. */
  handedOver?: string;
  /** A commit the server has not confirmed. */
  isUnsent = false;
  private typed = 0;

  next(isBroken: boolean) {
    this.typed += 1;
    return `${isBroken ? "broken" : "fine"} ${this.typed}`;
  }

  type(text: string) {
    // The tab's record is written over: what was handed over is in the survey copy.
    this.tab = {
      kept: this.tab?.kept,
      draft: this.tab?.draft ?? this.draft,
      text,
      isTyped: true,
    };
  }

  load() {
    this.loaded += 1;
    this.draft = `{"loaded":${this.loaded}}`;
  }

  pause() {
    if (!this.tab || !check(this.tab.text)) return;
    this.tab.kept = this.tab.text;
    this.typedOn.set(this.tab.text, this.tab.draft);
    this.handedOver = undefined;
    this.isUnsent = false;
  }

  leave() {
    if (this.tab?.kept) this.left.push(this.tab.kept);
    this.tab = undefined;
  }

  owed() {
    return [...this.left, ...(this.tab?.kept ? [this.tab.kept] : [])];
  }
}

function tracked(slot: TextSlot, pending: Promise<unknown>[]): TextSlot {
  const track = <T>(work: Promise<T>) => {
    pending.push(work.catch(() => {}));
    return work;
  };
  return {
    texts: slot.texts,
    keepText: (text) => track(slot.keepText(text)),
    clearText: () => track(slot.clearText()),
    adoptText: (id) => track(slot.adoptText(id)),
    discardText: (id) => track(slot.discardText(id)),
    releaseText: () => track(slot.releaseText()),
  };
}

type Stored = { text: string; baseHash?: string };

async function onDevice(scope: string): Promise<Stored[]> {
  return device("readonly", async (store) => {
    const keys = (await promisifyRequest(store.getAllKeys())) as unknown as [
      string,
      string,
    ][];
    const mine = keys.filter(([kind, of]) => kind === "text" && of === scope);
    const entries = await Promise.all(
      mine.map((key) =>
        promisifyRequest<Stored>(store.get(key as IDBValidKey)),
      ),
    );
    return entries.toSorted((a, b) => a.text.localeCompare(b.text));
  });
}

type World = {
  keeper: TextKeeper;
  author: Author;
  /** Puts another draft on screen. */
  draft(next: string): void;
  /** Closes the page, as a browser does, and opens the designer again. */
  reload(): Promise<void>;
};

const offeredTexts = ({ keeper }: World) =>
  keeper.offered().map(({ text }) => text);

async function open(world: World, index: number) {
  const { keeper, author } = world;
  const kept = keeper.offered().at(index);
  if (!kept) return;
  // Opening would replace what was typed here.
  const busy = !!author.tab?.isTyped;
  const isShown = await keeper.open(kept, () => true);
  if (!isShown) {
    if (!busy && !author.isUnsent)
      throw new Error(`refused to open ${kept.text}`);
    return;
  }
  author.leave();
  author.left.splice(author.left.indexOf(kept.text), 1);
  author.tab = {
    text: kept.text,
    kept: kept.text,
    draft: author.typedOn.get(kept.text) ?? author.draft,
    isTyped: false,
  };
}

const ACTIONS: Record<Step, (world: World) => unknown> = {
  typeBroken: ({ keeper, author }) => {
    const text = author.next(true);
    author.type(text);
    keeper.edited(text, check);
  },
  typeFine: ({ keeper, author }) => {
    const text = author.next(false);
    author.type(text);
    keeper.edited(text, check);
  },
  pause: ({ keeper, author }) => {
    author.pause();
    keeper.flush();
  },
  commit: ({ keeper, author }) => {
    if (!author.tab || check(author.tab.text)) return;
    author.handedOver = author.tab.kept ?? author.handedOver;
    author.tab = undefined;
    author.isUnsent = true;
    keeper.queued(1);
    keeper.committed();
  },
  serverHasIt: ({ keeper, author }) => {
    author.handedOver = undefined;
    author.isUnsent = false;
    keeper.queued(0);
  },
  leaveTab: ({ keeper, author }) => {
    author.pause();
    author.leave();
    keeper.setAside();
  },
  // A load closes the tab after the draft on screen has changed.
  load: (world) => {
    world.author.load();
    world.draft(world.author.draft);
    return ACTIONS.leaveTab(world);
  },
  openNewest: (world) => open(world, 0),
  openOldest: (world) => open(world, -1),
  discardChanges: ({ keeper, author }) => {
    author.tab = undefined;
    author.handedOver = undefined;
    author.isUnsent = false;
    keeper.drop();
  },
  reload: async (world) => {
    const { author } = world;
    author.pause();
    await world.reload();
    author.leave();
    // What the server never confirmed is offered again.
    if (author.handedOver) author.left.push(author.handedOver);
    author.handedOver = undefined;
    author.isUnsent = false;
  },
  discardOffered: ({ keeper, author }) => {
    const kept = keeper.offered().at(0);
    if (!kept) return;
    author.left.splice(author.left.indexOf(kept.text), 1);
    keeper.discard(kept);
  },
};

async function wronglyBased({ author }: World, stored: Stored[]) {
  for (const { text, baseHash } of stored) {
    const draft = author.typedOn.get(text);
    if (draft && baseHash !== (await writerHash(draft))) return text;
  }
}

async function compare(world: World, entries: Stored[]) {
  const { author } = world;
  const stored = entries.map(({ text }) => text);
  const missing = author.owed().filter((text) => !stored.includes(text));
  const extra = stored.filter(
    (text) => !author.owed().includes(text) && text !== author.handedOver,
  );
  const unoffered = author.left.filter(
    (text) => !offeredTexts(world).includes(text),
  );
  if (missing.length) return `not on the device: ${missing.join(", ")}`;
  if (unoffered.length) return `not offered: ${unoffered.join(", ")}`;
  if (extra.length) return `still on the device: ${extra.join(", ")}`;
  const moved = await wronglyBased(world, entries);
  if (moved) return `typed on another draft: ${moved}`;
}

let cases = 0;

/** A step, and whether its writes end before the next one. */
type Move = { step: Step; isSlow: boolean };

/** Plays the steps, and looks for a fault after each that waits for its writes. */
async function play(
  moves: Move[],
  world: World,
  settled: () => Promise<string | undefined>,
) {
  for (const [at, { step, isSlow }] of moves.entries()) {
    await ACTIONS[step](world);
    if (isSlow && at < moves.length - 1) continue;
    const fault = await settled();
    if (fault) return `step ${at + 1} ${step}: ${fault}`;
  }
}

/** The first broken rule of these steps, if any. */
async function run(moves: Move[]): Promise<string | undefined> {
  cases += 1;
  const scope = scopeOf("ann", String(cases));
  const pending: Promise<unknown>[] = [];
  let draft = "{}";
  let canvas: { onScreen: string };
  const designer = async () => {
    const tab = await openTabCopy(scope, "Survey");
    canvas = {
      onScreen: draft,
      savedHead: { version: "3", contentHash: "c" },
      publicationConflict: () => {},
    } as { onScreen: string };
    return textKeeper(
      tracked(tab, pending),
      canvas as unknown as Parameters<typeof textKeeper>[1],
      head,
    );
  };
  const world: World = {
    keeper: await designer(),
    author: new Author(),
    draft(next) {
      draft = next;
      canvas.onScreen = next;
    },
    async reload() {
      world.keeper.flush();
      await Promise.all(pending);
      page.closePage();
      world.keeper = await designer();
    },
  };
  try {
    return await play(moves, world, async () => {
      await Promise.all(pending);
      // A write waits for the next pause, so only what was paused on is owed until then.
      return compare(world, await onDevice(scope));
    });
  } catch (error) {
    return String(error);
  } finally {
    world.keeper.drop();
    page.closePage();
  }
}

/** A small seeded generator, so a failing case can be run again. */
function seeded(seed: number) {
  let state = seed;
  return (below: number) => {
    state = (state * 48271) % 2147483647;
    return state % below;
  };
}

/** Takes steps away for as long as the case still fails. */
async function shrunk(moves: Move[]) {
  let smallest = moves;
  for (let at = smallest.length - 1; at >= 0; at -= 1) {
    const without = smallest.toSpliced(at, 1);
    if (await run(without)) smallest = without;
  }
  const told = smallest.map((move) =>
    move.isSlow ? `${move.step}~` : move.step,
  );
  return `${told.join(" > ")} => ${await run(smallest)}`;
}

async function failures(seed: number, count: number) {
  const random = seeded(seed);
  const found = new Map<string, string>();
  for (let index = 0; index < count; index += 1) {
    const moves = Array.from({ length: 3 + random(8) }, () => ({
      step: STEPS[random(STEPS.length)],
      isSlow: random(3) === 0,
    }));
    const fault = await run(moves);
    const kind = fault?.replace(/step \d+ \w+: /, "").replace(/:.*/, "");
    if (kind && !found.has(kind)) found.set(kind, await shrunk(moves));
  }
  return [...found.values()];
}

const SEEDS = process.env.SEEDS?.split(",").map(Number) ?? [1, 7919];

beforeEach(freshDevice);

describe("kept JSON text over any order of events", () => {
  it.each(SEEDS)(
    "stays on the device and offered until saved or thrown away (seed %i)",
    async (seed) => {
      // Act & Assert
      expect(await failures(seed, Number(process.env.ORDERS ?? 40))).toEqual(
        [],
      );
    },
    60_000,
  );
});
