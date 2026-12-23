import { Serializer, SurveyModel } from "survey-core";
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

/** What SurveyJS makes of a definition. In design mode it loads no choices from the web. */
function read(definition: object) {
  const survey = new SurveyModel();
  survey.setDesignMode(true);
  survey.fromJSON(structuredClone(definition));
  const json: object = survey.toJSON();
  survey.dispose();
  return withoutRepeats(json);
}

const readsTheSame = ({ saved, canvas }: SavedAndShown) =>
  equalDefinition(saved, canvas) || equalDefinition(read(saved), read(canvas));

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

/** Both lists of one container, when their items stand in the same places. */
function listsOf(saved: Item, canvas: Item) {
  for (const key of LISTS) {
    const [left, right] = [saved[key], canvas[key]];
    if (!Array.isArray(left) || !Array.isArray(right)) continue;
    if (left.length === right.length)
      return { key, saved: left as Item[], canvas: right as Item[] };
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
  const lists = listsOf(edited.saved, edited.canvas);
  const known = listsOf(before.saved, before.canvas);
  if (!lists || known?.key !== lists.key) return edited;
  const places = new Map(known.canvas.map(({ name }, i) => [name, i]));
  const unread = lists.saved.flatMap((saved, i) => {
    const pair = { saved, canvas: lists.canvas[i] };
    if (equalDefinition(pair.saved, pair.canvas)) return [];
    const place = places.get(pair.canvas.name);
    if (place === undefined) return [pair];
    const last = { saved: known.saved[place], canvas: known.canvas[place] };
    return isSamePair(pair, last) ? [] : [onlyUnread(pair, last)];
  });
  const listOf = (side: keyof SavedAndShown) => ({
    ...edited[side],
    [lists.key]: unread.map((pair) => pair[side]),
  });
  return { saved: listOf("saved"), canvas: listOf("canvas") };
}

/** `edited` without what `before` already proved; all of it when a setting changed that questions read. */
function unproved(edited: SavedAndShown, before?: SavedAndShown) {
  const hasSameSettings =
    !!before &&
    equalDefinition(settingsOf(edited.saved), settingsOf(before.saved)) &&
    equalDefinition(settingsOf(edited.canvas), settingsOf(before.canvas));
  return hasSameSettings ? onlyUnread(edited, before) : edited;
}

/** The questions of both surveys that differ, outermost pages and panels left out. */
function differentQuestions(saved: Item, canvas: Item): [Item, Item][] {
  const lists = listsOf(saved, canvas);
  if (!lists) return [];
  return lists.saved.flatMap((item, i): [Item, Item][] => {
    const shown = lists.canvas[i];
    if (lists.key === "pages" || isPanel(shown))
      return differentQuestions(item, shown);
    return equalDefinition(item, shown) ? [] : [[item, shown]];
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

/** The container with some of its questions, at any depth, replaced. */
function replaced(container: Item, by: Map<Item, Item>): Item {
  const key = LISTS.find((list) => Array.isArray(container[list]));
  if (!key) return container;
  const items = container[key] as Item[];
  return {
    ...container,
    [key]: items.map((item) => by.get(item) ?? replaced(item, by)),
  };
}

/**
 * Only a survey that SurveyJS reads exactly as it reads the canvas may be saved: a stored value the
 * canvas does not show, such as a setting under its old name, would come back when the survey opens.
 */
export class CanvasProof {
  /** Reading a large survey takes about a second, so what this pair proved is not read again. */
  private proved?: SavedAndShown;
  /** Questions that would not open as shown, by name: they come back with each merge until a save. */
  private readonly wrong = new Map<unknown, [Item, Item]>();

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
    const { saved, canvas } = merged;
    const known = differentQuestions(saved, canvas).filter((pair) =>
      equalDefinition(this.wrong.get(pair[1].name), pair),
    );
    return { canvas, saved: replaced(saved, new Map(known)) };
  }

  private withShownQuestions(edited: SavedAndShown) {
    const { saved, canvas } = unproved(edited, this.proved);
    const settings = settingsOf(edited.canvas);
    const survey = (elements: Item[]) => ({
      ...settings,
      pages: [{ name: "p", elements }],
    });
    const areShown = (pairs: [Item, Item][]) =>
      readsTheSame({
        saved: survey(pairs.map(([question]) => question)),
        canvas: survey(pairs.map(([, shown]) => shown)),
      });
    const wrong = wrongAmong(differentQuestions(saved, canvas), areShown);
    for (const pair of wrong) this.wrong.set(pair[1].name, pair);
    return replaced(edited.saved, new Map(wrong));
  }
}
