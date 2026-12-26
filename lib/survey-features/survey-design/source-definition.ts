import { losesUnknown, withOwnUnknown } from "./own-unknown";

type RecordValue = Record<string, unknown>;

function record(value: unknown): value is RecordValue {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/** Exact JSON values: unlike SurveyJS answer comparison, true differs from "true". */
export function equalDefinition(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b))
    return (
      a.length === b.length && a.every((item, i) => equalDefinition(item, b[i]))
    );
  if (!record(a) || !record(b)) return false;
  return (
    Object.keys(a).length === Object.keys(b).length &&
    Object.keys(a).every(
      (key) => Object.hasOwn(b, key) && equalDefinition(a[key], b[key]),
    )
  );
}

function ambiguous(): never {
  throw new Error(
    "The editor and stored definition cannot be matched. Review the definition again.",
  );
}

function identity(item: unknown) {
  return record(item) ? (item.name ?? item.value) : item;
}

function typeOf(item: unknown) {
  return record(item) ? item.type : undefined;
}

/** The version to save of a question whose edits cannot be matched. */
type Take = (edited: RecordValue, source: unknown) => RecordValue;

/** As the canvas has it, with its own unknown properties; throws when it would still lose something unknown. */
export function withAllUnknown(edited: RecordValue, source: unknown) {
  const taken = withOwnUnknown(edited, source);
  return losesUnknown(taken, source) ? ambiguous() : taken;
}

function mergeList(
  source: unknown[],
  baseline: unknown[],
  edited: unknown[],
  take: Take,
): unknown[] {
  if (baseline.length !== source.length) return ambiguous();
  const byKey = indexByKey(baseline);
  const used = new Set<number>();
  // Unmatched baseline items were deleted (their source-only values go with them); unmatched edits are new.
  return edited.map(item => {
    const open = (byKey.get(identity(item)) ?? []).filter(i => !used.has(i));
    const index = matchingItem(open, baseline, item);
    if (index < 0) return item;
    used.add(index);
    return mergeItem(source[index], baseline[index], item, take);
  });
}

/** SurveyJS leaves `elements` out of a panel that has none it knows. */
export function isPanel(item: Record<string, unknown>) {
  return item.type === "panel" || "elements" in item;
}

function isQuestion(item: unknown): item is RecordValue {
  return record(item) && typeof item.type === "string" && typeof item.name === "string" && !isPanel(item);
}

/** A question whose edits cannot be matched is taken from the canvas; a panel can hold items the canvas does not show. */
function mergeItem(source: unknown, baseline: unknown, edited: unknown, take: Take) {
  if (!isQuestion(edited)) return mergeValue(source, baseline, edited, take);
  try {
    return mergeValue(source, baseline, edited, take);
  } catch {
    return take(edited, source);
  }
}

function indexByKey(items: unknown[]) {
  const byKey = new Map<unknown, number[]>();
  items.forEach((item, i) => {
    const key = identity(item);
    const indexes = byKey.get(key);
    if (indexes) indexes.push(i);
    else byKey.set(key, [i]);
  });
  return byKey;
}

/** The one unused item with the same name or value, or else an equal one (keyless: validators, triggers). */
function matchingItem(open: number[], baseline: unknown[], item: unknown) {
  if (open.length === 1 && identity(item) !== undefined) return open[0];
  return open.find(i => equalDefinition(baseline[i], item)) ?? -1;
}

function mergeRecord(
  source: RecordValue,
  baseline: RecordValue,
  edited: RecordValue,
  take: Take,
) {
  const result = { ...source };
  for (const key of Object.keys(baseline))
    if (!Object.hasOwn(edited, key)) delete result[key];
  for (const [key, value] of Object.entries(edited)) {
    if (equalDefinition(baseline[key], value)) continue;
    Object.defineProperty(result, key, {
      configurable: true,
      enumerable: true,
      writable: true,
      value: mergeValue(source[key], baseline[key], value, take),
    });
  }
  return result;
}

function mergeObject(source: RecordValue, baseline: unknown, edited: unknown, take: Take): unknown {
  if (record(baseline) && record(edited))
    return mergeRecord(source, baseline, edited, take);
  if (typeof baseline === "string" && source.default === baseline)
    return typeof edited === "string" ? { ...source, default: edited } : edited;
  // SurveyJS writes an item with nothing but its value (or name) as that bare value.
  if (shorthandOf(source, baseline))
    return mergeObject(source, lift(baseline, source), lift(edited, source), take);
  if (record(baseline) && shorthandOf(baseline, edited))
    return mergeObject(source, baseline, lift(edited, baseline), take);
  return ambiguous();
}

function shorthandOf(item: RecordValue, value: unknown) {
  return !record(value) && !Array.isArray(value) && value !== undefined && value === identity(item);
}

function lift(value: unknown, like: RecordValue): unknown {
  if (record(value) || Array.isArray(value)) return value;
  return Object.hasOwn(like, "name") ? { name: value } : { value };
}

function mergeValue(
  source: unknown,
  baseline: unknown,
  edited: unknown,
  take: Take,
): unknown {
  if (equalDefinition(baseline, edited)) return source;
  if (equalDefinition(baseline, source) || baseline === undefined)
    return edited;
  if (record(source)) return mergeObject(source, baseline, edited, take);
  if (Array.isArray(source) && Array.isArray(baseline) && Array.isArray(edited))
    return mergeList(source, baseline, edited, take);
  return ambiguous();
}
/** The two before the edit with the names that pages have now, so a renamed page is still the same page. */
function withRenamedPages(source: object, baseline: object, edited: object) {
  const [pages, before, after] = [source, baseline, edited].map(survey => {
    const list = (survey as RecordValue).pages;
    return Array.isArray(list) ? (list as RecordValue[]) : [];
  });
  if (pages.length !== before.length || after.length !== before.length) return { source, baseline };
  const isRenamed = (page: RecordValue, i: number) =>
    !after.some(({ name }) => name === page.name) &&
    !before.some(({ name }) => name === after[i].name) &&
    shareQuestion(page, after[i]);
  const names = before.map((page, i) => (isRenamed(page, i) ? { name: after[i].name } : undefined));
  if (!names.some(Boolean)) return { source, baseline };
  const renamed = (list: RecordValue[]) => ({ pages: list.map((page, i) => ({ ...page, ...names[i] })) });
  return { source: { ...source, ...renamed(pages) }, baseline: { ...baseline, ...renamed(before) } };
}

/** A page that replaced another one has none of its questions. */
function shareQuestion(before: RecordValue, after: RecordValue) {
  const namesOf = ({ elements }: RecordValue) => (Array.isArray(elements) ? elements.map(item => identity(item)) : []);
  const names = new Set(namesOf(before));
  return namesOf(after).some(name => names.has(name));
}

/** Replay only editor changes; values hidden or simplified by SurveyJS stay in the source. */
export function sourceWithEdits(
  source: object,
  baseline: object,
  edited: object,
  take: Take = withOwnUnknown,
): object {
  if (equalDefinition(baseline, edited)) return source;
  if (shorthand(source) && record(baseline) && Array.isArray(baseline.pages) && record(edited))
    return shorthandWithEdits(source, baseline, edited, take);
  const renamed = withRenamedPages(source, baseline, edited);
  const result = mergeValue(renamed.source, renamed.baseline, edited, take);
  return record(result) ? result : ambiguous();
}

/**
 * As `sourceWithEdits`, for a source with items the Creator dropped. A list that was edited loses those
 * items, since nothing says where they belong now; every other value stays.
 */
export function sourceWithKnownEdits(source: object, baseline: object, edited: object): object {
  if (shorthand(source)) {
    const known = withoutDropped(source, withoutPages(baseline), withoutPages(edited)) as object;
    return sourceWithEdits(known, baseline, edited);
  }
  const renamed = withRenamedPages(source, baseline, edited);
  const known = withoutDropped(renamed.source, renamed.baseline, edited) as object;
  return sourceWithEdits(known, renamed.baseline, edited);
}

/** The survey as a source with only `elements` holds it. */
function withoutPages(survey: object) {
  const { pages = [], ...rest } = survey as { pages?: RecordValue[] };
  const elements = pages.flatMap(({ elements }) => elements ?? []);
  // Pages that were added change the list, also when its questions stayed the same.
  return { ...rest, elements: pages.length > 1 ? [...elements, undefined] : elements };
}

function withoutDropped(source: unknown, baseline: unknown, edited: unknown): unknown {
  if (equalDefinition(baseline, edited)) return source;
  if (Array.isArray(source) && Array.isArray(baseline)) {
    const same = (list: unknown[], item: unknown) => list.find(other => identity(other) === identity(item) && typeOf(other) === typeOf(item));
    const known = source.length === baseline.length ? source : source.filter(item => same(baseline, item));
    const items = Array.isArray(edited) ? edited : [];
    return known.map((item, i) => withoutDropped(item, baseline[i], same(items, item)));
  }
  if (!record(source) || !record(baseline) || !record(edited)) return source;
  return Object.fromEntries(
    Object.entries(source).map(([key, value]) => [key, withoutDropped(value, baseline[key], edited[key])]),
  );
}

function shorthand(source: object): source is RecordValue {
  return record(source) && Array.isArray(source.elements) && !Object.hasOwn(source, "pages");
}

/** Keeps `elements` while the canvas is one default page; expands to `pages` once it is not. */
function shorthandWithEdits(source: RecordValue, baseline: RecordValue, edited: RecordValue, take: Take) {
  const flat = singlePageElements(baseline);
  if (singleDefaultPage(edited)) return sourceWithEdits(source, flat, singlePageElements(edited), take);
  // One page on both sides is the same page, so a rename keeps the source's hidden values.
  const name = onlyPageName(edited) ?? "page1";
  const { elements, ...survey } = source;
  const pages = (baseline.pages as RecordValue[]).map(page => ({ ...page, name }));
  return sourceWithEdits({ ...survey, pages: [{ name, elements }] }, { ...baseline, pages }, edited, take);
}

function onlyPageName({ pages }: RecordValue) {
  return Array.isArray(pages) && pages.length === 1 && record(pages[0]) ? pages[0].name : undefined;
}

function singleDefaultPage({ pages }: RecordValue) {
  if (!Array.isArray(pages) || pages.length !== 1 || !record(pages[0])) return false;
  const { elements: _elements, name, ...other } = pages[0];
  return name === "page1" && !Object.keys(other).length;
}

function singlePageElements(definition: RecordValue) {
  if (!singleDefaultPage(definition)) return ambiguous();
  const { pages, ...survey } = definition;
  return { ...survey, elements: (pages as RecordValue[])[0].elements };
}
