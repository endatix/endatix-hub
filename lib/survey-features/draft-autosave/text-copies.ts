import { promisifyRequest } from "idb-keyval";
import {
  FORMAT,
  change,
  claim,
  isExpired,
  keyOf,
  lockName,
  orRelease,
  partsOf,
  stored,
  within,
  type StoredKey,
  type Tab,
} from "./copy-store";

/**
 * JSON tab text that could not be saved. It is stored beside the survey copy of a tab, never in it:
 * the survey may be saved while the text is not, and no designer restores the text by itself.
 */
export type UnsavedText = {
  text: string;
  /** `number`: the text has a number that a browser would change. */
  reason: "error" | "number";
  /** Fingerprint of the draft it was typed on. */
  baseHash?: string;
};
export type KeptText = UnsavedText & { id: string; at: number };
/** The fingerprint may still be on its way: the write waits for it in its turn. */
export type TextToKeep = Omit<UnsavedText, "baseHash"> & {
  /** Names the record before it is written; without one the tab's record is written over. */
  id?: string;
  baseHash?: string | PromiseLike<string>;
};

type TextEntry = Omit<KeptText, "id"> & { format: number; formName: string };
type StoredText = Tab & { entry: TextEntry };

function readTexts(isWanted: (text: Tab) => boolean): Promise<StoredText[]> {
  return stored("readonly", async (store) => {
    const keys = (await promisifyRequest(
      store.getAllKeys(),
    )) as unknown as StoredKey[];
    const texts = keys
      .map(([kind, scope, id]) => ({ kind, scope, id }))
      .filter((key) => key.kind === "text" && isWanted(key));
    return Promise.all(
      texts.map(async ({ scope, id }) => ({
        scope,
        id,
        entry: await promisifyRequest<TextEntry>(
          store.get(keyOf("text", { scope, id })),
        ),
      })),
    );
  });
}

async function readLeftTexts(isWanted: (text: Tab) => boolean) {
  const texts = await readTexts(isWanted);
  const { held = [] } = await navigator.locks.query();
  const open = new Set(held.map(({ name }) => name));
  return texts.filter((one) => !open.has(lockName(one, "text")));
}

const isOffered = ({ entry }: StoredText) =>
  entry.format === FORMAT && !isExpired(entry.at);

const keptTextOf = ({
  id,
  entry: { text, reason, baseHash, at },
}: StoredText): KeptText => ({ id, text, reason, baseHash, at });

async function leftTexts(scope: string): Promise<KeptText[]> {
  const texts = await readLeftTexts((one) => one.scope === scope);
  return texts
    .filter((one) => isOffered(one))
    .map((one) => keptTextOf(one))
    .sort((a, b) => b.at - a.at);
}

export async function hasLeftText(scope: string) {
  return (await leftTexts(scope)).length > 0;
}

/** Name of each form with unsaved text, by its id. */
export async function textFormsOf(isWanted: (text: Tab) => boolean) {
  return (await readTexts(isWanted)).map(
    ({ scope, entry }): [string, string] => [
      partsOf(scope).formId,
      entry.formName,
    ],
  );
}

/** Within the caller's transaction, so that signing out takes them with the copies. */
export async function deleteTextsOf(
  store: IDBObjectStore,
  isWanted: (text: Tab) => boolean,
) {
  const keys = (await promisifyRequest(
    store.getAllKeys(),
  )) as unknown as StoredKey[];
  for (const [kind, scope, id] of keys)
    if (kind === "text" && isWanted({ scope, id }))
      store.delete([kind, scope, id]);
}

async function removeLeft(text: Tab) {
  const release = await claim(text, "text");
  if (!release) return;
  await stored("readwrite", (store) => {
    store.delete(keyOf("text", text));
    return promisifyRequest(store.transaction);
  }).finally(release);
}

export async function deleteLeftTexts(scope: string) {
  for (const one of await readTexts((text) => text.scope === scope))
    await removeLeft(one);
}

export async function tidyTexts() {
  for (const one of await readTexts(() => true))
    if (isExpired(one.entry.at)) await removeLeft(one);
}

/** The text of one open designer. */
export type TextSlot = {
  /** What earlier tabs left unsaved, newest first. Nothing opens it by itself. */
  texts: KeptText[];
  /** Keeps what this tab's JSON tab holds. Rejects when this device does not keep it. */
  keepText(text: TextToKeep): Promise<KeptText>;
  /** This tab's text is saved, or gone from the JSON tab. */
  clearText(): Promise<void>;
  /** Makes a left text this tab's own. `false` when another tab has it. */
  adoptText(id: string): Promise<KeptText | undefined>;
  discardText(id: string): Promise<void>;
  releaseText(): Promise<void>;
};

type Held = { id: string; release: () => Promise<void> };

function oneAtATime() {
  let queue: Promise<unknown> = Promise.resolve();
  return <T>(work: () => Promise<T>) => {
    const done = queue.then(work);
    queue = done.catch(() => {});
    return done;
  };
}

class OwnText {
  private held?: Held;

  constructor(
    private readonly tab: Tab,
    private readonly formName: string,
  ) {}

  private textOf(id: string) {
    return { scope: this.tab.scope, id };
  }

  private async hold(id: string) {
    const release = await claim(this.textOf(id), "text");
    if (release) this.held = { id, release };
    return !!release;
  }

  private async write(id: string, entry?: TextEntry) {
    const key = keyOf("text", this.textOf(id));
    const done = change(this.tab, (store) => {
      if (entry) store.put(entry, key);
      else store.delete(key);
    });
    if (!(await within(done)))
      throw new Error("This tab may not keep a copy any more.");
  }

  async keep({ id: named, ...text }: TextToKeep) {
    const wanted = named ?? this.held?.id ?? crypto.randomUUID();
    if (this.held?.id !== wanted) {
      await this.letGo();
      await this.hold(wanted);
    }
    const baseHash = await text.baseHash;
    const { formName } = this;
    const at = Date.now();
    const entry = { ...text, baseHash, format: FORMAT, formName, at };
    const { id } = this.held!;
    await this.write(id, entry);
    return { ...entry, id };
  }

  async clear() {
    if (!this.held) return;
    await this.write(this.held.id);
    await this.letGo();
  }

  /** The record as the device holds it now: another tab may have written it since it was offered. */
  async adopt(id: string): Promise<KeptText | undefined> {
    await this.letGo();
    if (!(await this.hold(id))) return undefined;
    const [still] = await orRelease(
      () => this.letGo(),
      () => within(readTexts((one) => one.id === id)),
    );
    if (still) return keptTextOf(still);
    await this.letGo();
  }

  discard(id: string) {
    return this.held?.id === id ? this.write(id) : removeLeft(this.textOf(id));
  }

  async letGo() {
    const { held } = this;
    this.held = undefined;
    await held?.release();
  }
}

/** `tab` is the entry that gates the writes: signing out removes it. */
export async function textSlot(tab: Tab, formName: string): Promise<TextSlot> {
  const own = new OwnText(tab, formName);
  const inOrder = oneAtATime();
  return {
    texts: await within(leftTexts(tab.scope)).catch(() => []),
    keepText: (text) => inOrder(() => own.keep(text)),
    clearText: () => inOrder(() => own.clear()),
    adoptText: (id) => inOrder(() => own.adopt(id)),
    discardText: (id) => inOrder(() => own.discard(id)),
    releaseText: () => inOrder(() => own.letGo()),
  };
}
