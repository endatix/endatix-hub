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

function mergeList(
  source: unknown[],
  baseline: unknown[],
  edited: unknown[],
): unknown[] {
  if (baseline.length !== source.length) return ambiguous();
  const keys = baseline.map(item => identity(item));
  const editedKeys = edited.map(item => identity(item));
  if (equalDefinition(keys, editedKeys))
    return edited.map((v, i) => mergeValue(source[i], baseline[i], v));
  if (!unambiguousKeys(keys) || !unambiguousKeys(editedKeys)) return ambiguous();
  // A deleted item's source-only values go with it; a rename (same body) keeps them.
  const removed = keys.flatMap((key, i) => (editedKeys.includes(key) ? [] : [i]));
  return edited.map((v, i) => {
    const kept = keys.indexOf(editedKeys[i]);
    const index = kept < 0 ? renamedFrom(removed, baseline, v) : kept;
    return index < 0 ? v : mergeValue(source[index], baseline[index], v);
  });
}

/** The one removed record whose body, apart from its name or value, equals the added record. */
function renamedFrom(removed: number[], baseline: unknown[], item: unknown) {
  // A bare item has no body to compare: it is new.
  if (!record(item)) return -1;
  const matches = removed.filter(i => {
    const prior = baseline[i];
    return record(prior) && equalDefinition(body(prior), body(item));
  });
  if (matches.length !== 1) return -1;
  removed.splice(removed.indexOf(matches[0]), 1);
  return matches[0];
}

function body(item: RecordValue) {
  const { name: _name, value: _value, ...rest } = item;
  return rest;
}

function unambiguousKeys(keys: unknown[]) {
  return !keys.includes(undefined) && new Set(keys).size === keys.length;
}
function mergeRecord(
  source: RecordValue,
  baseline: RecordValue,
  edited: RecordValue,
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
      value: mergeValue(source[key], baseline[key], value),
    });
  }
  return result;
}

function mergeObject(source: RecordValue, baseline: unknown, edited: unknown): unknown {
  if (record(baseline) && record(edited))
    return mergeRecord(source, baseline, edited);
  if (typeof baseline === "string" && source.default === baseline)
    return typeof edited === "string" ? { ...source, default: edited } : edited;
  // SurveyJS writes an item with nothing but its value (or name) as that bare value.
  if (shorthandOf(source, baseline))
    return mergeObject(source, lift(baseline, source), lift(edited, source));
  if (record(baseline) && shorthandOf(baseline, edited))
    return mergeObject(source, baseline, lift(edited, baseline));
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
): unknown {
  if (equalDefinition(baseline, edited)) return source;
  if (equalDefinition(baseline, source) || baseline === undefined)
    return edited;
  if (record(source)) return mergeObject(source, baseline, edited);
  if (Array.isArray(source) && Array.isArray(baseline) && Array.isArray(edited))
    return mergeList(source, baseline, edited);
  return ambiguous();
}
/** Replay only editor changes; values hidden or simplified by SurveyJS stay in the source. */
export function sourceWithEdits(
  source: object,
  baseline: object,
  edited: object,
): object {
  if (equalDefinition(baseline, edited)) return source;
  if (shorthand(source) && record(baseline) && Array.isArray(baseline.pages) && record(edited))
    return shorthandWithEdits(source, baseline, edited);
  const result = mergeValue(source, baseline, edited);
  return record(result) ? result : ambiguous();
}

function shorthand(source: object): source is RecordValue {
  return record(source) && Array.isArray(source.elements) && !Object.hasOwn(source, "pages");
}

/** Keeps `elements` while the canvas is one default page; expands to `pages` once it is not. */
function shorthandWithEdits(source: RecordValue, baseline: RecordValue, edited: RecordValue) {
  const flat = singlePageElements(baseline);
  if (singleDefaultPage(edited)) return sourceWithEdits(source, flat, singlePageElements(edited));
  // One page on both sides is the same page, so a rename keeps the source's hidden values.
  const name = onlyPageName(edited) ?? "page1";
  const { elements, ...survey } = source;
  const pages = (baseline.pages as RecordValue[]).map(page => ({ ...page, name }));
  return sourceWithEdits({ ...survey, pages: [{ name, elements }] }, { ...baseline, pages }, edited);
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
