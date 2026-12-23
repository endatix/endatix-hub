import { Serializer, SurveyModel } from "survey-core";
import { withOwnUnknown } from "./own-unknown";
import { equalDefinition, isPanel } from "./source-definition";

type Item = Record<string, unknown>;

/** A survey to save, and the canvas it must show when it is opened again. */
interface SavedAndShown {
  saved: Item;
  canvas: Item;
}

/**
 * A text in several languages without those that repeat the default. An edit in SurveyJS drops them
 * and a load keeps them, and respondents see the same. A regional one can hide its own language.
 */
function withoutRepeats(value: unknown): unknown {
  if (Array.isArray(value)) return value.map((item) => withoutRepeats(item));
  if (value === null || typeof value !== "object") return value;
  const { default: text } = value as Item;
  const entries = Object.entries(value).filter(
    ([key, other]) =>
      typeof text !== "string" ||
      key === "default" ||
      key.includes("-") ||
      other !== text,
  );
  if (typeof text === "string" && entries.length === 1) return text;
  return Object.fromEntries(
    entries.map(([key, other]) => [key, withoutRepeats(other)]),
  );
}

/** A definition opened in design mode, which loads no choices from the web. */
function opened<T>(definition: object, look: (survey: SurveyModel) => T): T {
  const survey = new SurveyModel();
  survey.setDesignMode(true);
  survey.fromJSON(structuredClone(definition));
  const seen = look(survey);
  survey.dispose();
  return seen;
}

/** What SurveyJS makes of a definition. */
const read = (definition: object) =>
  withoutRepeats(opened(definition, (survey) => survey.toJSON()));

/** Whether the definition has a property or an element that SurveyJS does not know, so a canvas is without it. */
export const hasUnknown = (definition: object) =>
  opened(definition, (survey) => !!survey.jsonErrors?.length);

function readsTheSame({ saved, canvas }: SavedAndShown) {
  if (equalDefinition(saved, canvas)) return true;
  const shown = read(saved);
  // SurveyJS does not read every canvas back as it is, so one that is shown as it is also counts.
  return (
    equalDefinition(shown, withoutRepeats(canvas)) ||
    equalDefinition(shown, read(canvas))
  );
}

const NOT_SETTINGS = new Set([
  "pages",
  "elements",
  "triggers",
  "calculatedValues",
]);

/** Free text, such as a title or an address, and not one of a list, such as the language. */
function isFreeText(key: string) {
  const property = Serializer.findProperty("survey", key);
  if (!property) return false;
  return (
    property.isLocalizable ||
    (property.type === "string" && !property.hasChoices)
  );
}

/** A question never reads the survey's own texts and logic. */
const isSetting = (key: string) => !NOT_SETTINGS.has(key) && !isFreeText(key);

/** The settings that can change how a question is read. */
const settingsOf = (survey: Item): Item =>
  Object.fromEntries(Object.entries(survey).filter(([key]) => isSetting(key)));

/** A survey with only `elements` has them on one page. */
function withPages(survey: object): Item {
  const { elements, ...rest } = survey as Item;
  if (!Array.isArray(elements) || "pages" in rest) return survey as Item;
  return { ...rest, pages: [{ name: "page1", elements }] };
}

const LISTS = ["pages", "elements"] as const;

/** The items of one container in pairs, when both lists have as many. */
function pairsOf({ saved, canvas }: SavedAndShown) {
  for (const key of LISTS) {
    const [left, right] = [saved[key], canvas[key]];
    if (!Array.isArray(left) || !Array.isArray(right)) continue;
    if (left.length !== right.length) continue;
    const pairs = left.map(
      (item, i): SavedAndShown => ({ saved: item, canvas: right[i] }),
    );
    return { key, pairs };
  }
  return undefined;
}

const isSamePair = (a: SavedAndShown, b: SavedAndShown) =>
  equalDefinition(a.saved, b.saved) && equalDefinition(a.canvas, b.canvas);

/** The two containers without the items that were read before, the same on both sides. */
function onlyUnread(
  edited: SavedAndShown,
  before: SavedAndShown,
): SavedAndShown {
  const lists = pairsOf(edited);
  const known = pairsOf(before);
  if (!lists || known?.key !== lists.key) return edited;
  const byName = new Map(known.pairs.map((pair) => [pair.canvas.name, pair]));
  const unread = lists.pairs.flatMap((pair) => {
    if (equalDefinition(pair.saved, pair.canvas)) return [];
    const last = byName.get(pair.canvas.name);
    if (!last) return [pair];
    return isSamePair(pair, last) ? [] : [onlyUnread(pair, last)];
  });
  const listOf = (side: keyof SavedAndShown) => ({
    ...edited[side],
    [lists.key]: unread.map((pair) => pair[side]),
  });
  return { saved: listOf("saved"), canvas: listOf("canvas") };
}

/** SurveyJS names an item without a name by its place, so it cannot be read apart from the others. */
const isNamed = (container: Item): boolean =>
  LISTS.every((key) => {
    const items = container[key];
    return (
      !Array.isArray(items) ||
      items.every((item: Item) => !!item?.name && isNamed(item))
    );
  });

/** `edited` without what `before` already proved; all of it when a setting changed that questions read. */
function unproved(edited: SavedAndShown, before?: SavedAndShown) {
  const hasSameSettings =
    !!before &&
    equalDefinition(settingsOf(edited.saved), settingsOf(before.saved)) &&
    equalDefinition(settingsOf(edited.canvas), settingsOf(before.canvas));
  return hasSameSettings && isNamed(edited.saved)
    ? onlyUnread(edited, before)
    : edited;
}

/** The questions that differ, outermost pages and panels left out. */
function differentQuestions(edited: SavedAndShown): SavedAndShown[] {
  const lists = pairsOf(edited);
  if (!lists) return [];
  return lists.pairs.flatMap((pair) => {
    if (lists.key === "pages" || isPanel(pair.canvas))
      return differentQuestions(pair);
    return equalDefinition(pair.saved, pair.canvas) ? [] : [pair];
  });
}

/** The pairs that are not shown, found by halves: reading them one by one takes too long on a large survey. */
function wrongAmong<T>(pairs: T[], areShown: (pairs: T[]) => boolean): T[] {
  if (pairs.length === 0 || areShown(pairs)) return [];
  if (pairs.length === 1) return pairs;
  const half = Math.ceil(pairs.length / 2);
  return [pairs.slice(0, half), pairs.slice(half)].flatMap((part) =>
    wrongAmong(part, areShown),
  );
}

/** The survey with other versions of some of its questions, at any depth. */
function withShown(container: Item, shown: ReadonlyMap<Item, Item>): Item {
  const replaced = (container: Item): Item => {
    const key = LISTS.find((list) => Array.isArray(container[list]));
    if (!key) return container;
    const items = container[key] as Item[];
    return {
      ...container,
      [key]: items.map((item) => shown.get(item) ?? replaced(item)),
    };
  };
  return replaced(container);
}

type Repaired = SavedAndShown & { shown: Item };

/** Whether questions open as shown in a survey with these settings. */
const shownIn = (settings: Item) => (pairs: SavedAndShown[]) => {
  const survey = (elements: Item[]) => ({
    ...settings,
    pages: [{ name: "p", elements }],
  });
  return readsTheSame({
    saved: survey(pairs.map(({ saved }) => saved)),
    canvas: survey(pairs.map(({ canvas }) => canvas)),
  });
};

/** What to save for each: the canvas's version, with the question's own unknown properties if it still opens as shown. */
function repairs(
  wrong: SavedAndShown[],
  areShown: (pairs: SavedAndShown[]) => boolean,
): Repaired[] {
  const kept = wrong.map(({ saved, canvas }) => ({
    saved: withOwnUnknown(canvas, saved),
    canvas,
  }));
  const lost = new Set(wrongAmong(kept, areShown));
  return wrong.map((pair, i) => ({
    ...pair,
    shown: lost.has(kept[i]) ? pair.canvas : kept[i].saved,
  }));
}

/**
 * Only a survey that SurveyJS reads exactly as it reads the canvas may be saved: a stored value the
 * canvas does not show, such as a setting under its old name, would come back when the survey opens.
 */
export class CanvasProof {
  /** Reading a large survey takes about a second, so what this pair proved is not read again. */
  private proved?: SavedAndShown;
  /** Questions that would not open as shown, by name, with what to save: they come back with each merge until a save. */
  private readonly wrong = new Map<unknown, Repaired>();

  /** `loaded` is a survey and the canvas that was opened from it. */
  constructor(loaded?: { saved: object; canvas: object }) {
    if (!loaded) return;
    const { saved, canvas } = loaded;
    this.proved = { saved: withPages(saved), canvas: withPages(canvas) };
  }

  /** `saved`, or it with the canvas's version of the questions that differ; `undefined` when it still differs. */
  asShown(saved: object, canvas: object): object | undefined {
    const merged = { saved: withPages(saved), canvas: withPages(canvas) };
    const edited = this.withoutKnownWrong(merged);
    if (this.proves(edited)) return edited === merged ? saved : edited.saved;
    const repaired = this.withShownQuestions(edited);
    return this.proves({ ...edited, saved: repaired }) ? repaired : undefined;
  }

  private proves(edited: SavedAndShown) {
    if (!readsTheSame(unproved(edited, this.proved))) return false;
    this.proved = edited;
    return true;
  }

  private withoutKnownWrong(merged: SavedAndShown): SavedAndShown {
    if (this.wrong.size === 0) return merged;
    const known = new Map(
      differentQuestions(merged).flatMap((pair): [Item, Item][] => {
        const last = this.wrong.get(pair.canvas.name);
        return last && isSamePair(pair, last) ? [[pair.saved, last.shown]] : [];
      }),
    );
    return { ...merged, saved: withShown(merged.saved, known) };
  }

  private withShownQuestions(edited: SavedAndShown) {
    const areShown = shownIn(settingsOf(edited.canvas));
    const candidates = differentQuestions(unproved(edited, this.proved));
    const shown = new Map<Item, Item>();
    for (const pair of repairs(wrongAmong(candidates, areShown), areShown)) {
      this.wrong.set(pair.canvas.name, pair);
      shown.set(pair.saved, pair.shown);
    }
    return withShown(edited.saved, shown);
  }
}
