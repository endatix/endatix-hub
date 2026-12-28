import { decodeHTMLStrict } from "entities";
import type {
  DraftChange,
  DraftComparison,
} from "@/lib/endatix-api/forms/draft-types";

/** More rows than an author reads, few enough to open at once. */
export const MAX_ROWS = 200;
const MAX_TEXT = 120;

export type ChangeRow = {
  /** Unique in the comparison: it has one change of a kind per path, while two rows can read the same. */
  key: string;
  kind: DraftChange["kind"];
  /** What changed, as the author knows it: "City", or "City › Sofia" for a choice. Empty for the page or form itself. */
  subject: string;
  property?: string;
  before?: string;
  after?: string;
};

type ChangedPage = { key: string; title: string; rows: ChangeRow[] };

export type DraftChanges = {
  /** The live version it is compared with; `null` before the first one. */
  publishedNumber: number | null;
  /** `false` when there are changes the API cannot take apart. */
  isListed: boolean;
  total: number;
  shown: number;
  /** Settings of the survey itself have an empty `key`. */
  pages: ChangedPage[];
};

type Item = Record<string, unknown>;
const isItem = (value: unknown): value is Item =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const TAG = /<\/?[a-z][^<>]*>/gi;

/** `undefined` for anything that is not one value. */
function textOf(value: unknown): string | undefined {
  const text = isItem(value) ? value.default : value;
  if (typeof text === "string") return text;
  return typeof text === "number" || typeof text === "boolean"
    ? String(text)
    : undefined;
}

/** A text without its markup, as a reader sees it. */
function readable(value: unknown): string | undefined {
  const text = textOf(value);
  return text && shortened(decodeHTMLStrict(text.replaceAll(TAG, " ")));
}

function shortened(value: unknown): string | undefined {
  const plain = textOf(value)?.replaceAll(/\s+/g, " ").trim();
  if (plain === undefined) return undefined;
  return plain.length > MAX_TEXT ? `${plain.slice(0, MAX_TEXT)}…` : plain;
}

/** Its "<" is a comparison, not a tag. */
const isExpression = ({ path }: DraftChange) =>
  /(?:If|expression)$/i.test(path);

/** The old and the new text, unless one of them cannot be shown or they read the same. */
function textsOf(change: DraftChange) {
  const { before, after } = change;
  const read = isExpression(change) ? shortened : readable;
  const texts = { before: read(before), after: read(after) };
  const isUnreadable =
    ((before ?? undefined) !== undefined && texts.before === undefined) ||
    ((after ?? undefined) !== undefined && texts.after === undefined);
  return isUnreadable || texts.before === texts.after ? {} : texts;
}

const unescaped = (part: string) =>
  part.replaceAll("~1", "/").replaceAll("~0", "~");
const isKeyed = (segment: string) => /^(name|value|index):/.test(segment);
const keyOf = (segment: string) => segment.slice(segment.indexOf(":") + 1);
/** A `value:` key is JSON, escaped in the API's own way. */
const valueOf = (segment: string): unknown => parsed(keyOf(segment));

function placeOf(segment: string) {
  if (segment.startsWith("index:")) return String(Number(keyOf(segment)) + 1);
  return segment.startsWith("value:")
    ? String(valueOf(segment))
    : keyOf(segment);
}

function memberOf(list: unknown[], segment: string): unknown {
  const key = keyOf(segment);
  if (segment.startsWith("index:")) return list[Number(key)];
  if (segment.startsWith("name:"))
    return list.find((item) => isItem(item) && item.name === key);
  const value = valueOf(segment);
  return list.find((item) => (isItem(item) ? item.value : item) === value);
}

function childOf(node: unknown, segment: string): unknown {
  if (Array.isArray(node)) return memberOf(node, segment);
  return isItem(node) && Object.hasOwn(node, segment)
    ? node[segment]
    : undefined;
}

function labelOf(node: unknown, segment: string): string {
  const known = isItem(node)
    ? [node.title, node.text, node.name, node.value]
    : [node];
  return (
    known.map((value) => readable(value)).find(Boolean) ?? placeOf(segment)
  );
}

/** Their members need no more than a name. */
const PLAIN_LISTS = new Set([
  "pages",
  "elements",
  "templateElements",
  "choices",
]);

/** The path's pages, questions and choices by their titles, and the setting below them. */
function locate(survey: unknown, path: string) {
  const labels: string[] = [];
  let property: string[] = [];
  let node = survey;
  for (const part of path.split("/").slice(1)) {
    const segment = unescaped(part);
    node = childOf(node, segment);
    if (isKeyed(segment)) {
      const lists = property.filter((name) => !PLAIN_LISTS.has(name));
      labels.push(...lists, labelOf(node, segment));
      property = [];
    } else property.push(segment);
  }
  return { labels, property: property.join(" › ") };
}

function rowOf(change: DraftChange, survey: unknown): ChangeRow {
  const { labels, property } = locate(survey, change.path);
  const subject = isOnPage(change) ? labels.slice(1) : labels;
  const row = {
    key: `${change.kind} ${change.path}`,
    kind: change.kind,
    subject: subject.join(" › "),
  };
  if (!property) return row;
  return { ...row, property, ...withoutUnset(textsOf(change)) };
}

const isOnPage = ({ path }: DraftChange) => path.startsWith("/pages/");
const pageKey = (change: DraftChange) =>
  isOnPage(change) ? change.path.split("/", 3)[2] : "";

function withoutUnset<T extends object>(values: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(values).filter(([, value]) => value !== undefined),
  ) as Partial<T>;
}

function parsed(json: string | undefined): unknown {
  try {
    return JSON.parse(json ?? "{}");
  } catch {
    return undefined;
  }
}

/** As the draft has it, or as the live form had a page that is gone. */
function pageTitle(key: string, ...surveys: unknown[]) {
  const path = `/pages/${key}`;
  const survey = surveys.find((survey) =>
    childOf(childOf(survey, "pages"), unescaped(key)),
  );
  return locate(survey, path).labels[0];
}

/** A comparison as the rows an author reads, by page. A large survey's texts and values stay on the server. */
export function listChanges(comparison: DraftComparison): DraftChanges {
  const { publishedNumber, changes } = comparison;
  const total = changes.length;
  if (changes.some(({ path }) => path === ""))
    return { publishedNumber, isListed: false, total, shown: 0, pages: [] };
  const live = parsed(comparison.publishedJson);
  const draft = parsed(comparison.draftJson);
  const pages = new Map<string, ChangedPage>();
  const listed = changes.slice(0, MAX_ROWS);
  for (const change of listed) {
    const survey = change.kind === "removed" ? live : draft;
    const key = pageKey(change);
    const page = pages.get(key) ?? {
      key,
      title: key ? pageTitle(key, draft, live) : "Form",
      rows: [],
    };
    page.rows.push(rowOf(change, survey));
    pages.set(key, page);
  }
  return {
    publishedNumber,
    isListed: true,
    total,
    shown: listed.length,
    pages: [...pages.values()],
  };
}
