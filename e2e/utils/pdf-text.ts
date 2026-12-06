import { inflateSync } from "node:zlib";

/**
 * The text a reader sees in a submission PDF, one shown string per line. Reads what `@react-pdf/renderer`
 * writes: Flate streams, Identity-H fonts with a ToUnicode CMap, and hex strings in `Tj` / `TJ`. Font
 * resource names (`/F2`) are document-wide there, so one map covers every page.
 */
export function pdfText(bytes: Buffer): string {
  const objects = readObjects(bytes);
  const cmaps = new Map<string, Map<string, string>>();
  for (const [name, ref] of fontResources(objects)) {
    const toUnicode = /\/ToUnicode (\d+) 0 R/.exec(
      objects.get(ref)?.dict ?? "",
    )?.[1];
    const cmap = toUnicode ? objects.get(toUnicode)?.stream : undefined;
    if (cmap) cmaps.set(name, parseCmap(cmap));
  }
  const lines: string[] = [];
  for (const { stream } of objects.values()) {
    if (stream?.includes("BT")) lines.push(...showText(stream, cmaps));
  }
  return lines.join("\n");
}

type PdfObject = { dict: string; stream?: string };

function readObjects(bytes: Buffer): Map<string, PdfObject> {
  const source = bytes.toString("latin1");
  const objects = new Map<string, PdfObject>();
  for (const match of source.matchAll(/(\d+) 0 obj\b/g)) {
    const start = match.index + match[0].length;
    const end = source.indexOf("endobj", start);
    const body = source.slice(start, end);
    const streamAt = body.search(/stream\r?\n/);
    if (streamAt < 0) {
      objects.set(match[1], { dict: body });
      continue;
    }
    const dataStart = start + body.indexOf("\n", streamAt) + 1;
    const raw = bytes.subarray(
      dataStart,
      source.indexOf("endstream", dataStart),
    );
    const dict = body.slice(0, streamAt);
    objects.set(match[1], {
      dict,
      stream: (dict.includes("/FlateDecode") ? inflateSync(raw) : raw).toString(
        "latin1",
      ),
    });
  }
  return objects;
}

function fontResources(objects: Map<string, PdfObject>): Map<string, string> {
  const blocks = [...objects.values()].flatMap(({ dict }) =>
    [...dict.matchAll(/\/Font\s*<<([^>]*)>>/g)].map((block) => block[1]),
  );
  const entries = blocks.flatMap((block) => [
    ...block.matchAll(/\/(\w+) (\d+) 0 R/g),
  ]);
  return new Map(entries.map((entry) => [entry[1], entry[2]]));
}

const BFCHAR = /beginbfchar([^]*?)endbfchar/g;
const BFRANGE = /beginbfrange([^]*?)endbfrange/g;

/** Each section's body in a CMap, for BFCHAR or BFRANGE. */
function sections(cmap: string, section: RegExp): string[] {
  return [...cmap.matchAll(section)].map((match) => match[1]);
}

/** Glyph code (4 hex digits) to text, from `bfchar` and `bfrange` (both the offset and the array form). */
export function parseCmap(cmap: string): Map<string, string> {
  const map = new Map<string, string>();
  const chars = sections(cmap, BFCHAR).flatMap((body) => [
    ...body.matchAll(/<(\w+)>\s*<([\w\s]+)>/g),
  ]);
  for (const entry of chars) map.set(entry[1].toLowerCase(), utf16(entry[2]));
  const ranges = sections(cmap, BFRANGE).flatMap((body) => [
    ...body.matchAll(/<(\w+)>\s*<(\w+)>\s*(\[[^\]]*\]|<[\w\s]+>)/g),
  ]);
  for (const [code, text] of ranges.flatMap((entry) => rangeEntries(entry)))
    map.set(code, text);
  return map;
}

/** One `bfrange` entry (`<from> <to> target`): an array of targets, or a first target that each later code adds one to. */
function rangeEntries([, fromHex, toHex, target]: RegExpMatchArray): [
  string,
  string,
][] {
  const [from, to] = [parseInt(fromHex, 16), parseInt(toHex, 16)];
  const targets = target.startsWith("[")
    ? [...target.matchAll(/<([\w\s]+)>/g)].map((each) => utf16(each[1]))
    : null;
  const first = targets
    ? 0
    : parseInt(target.slice(1, -1).replace(/\s/g, ""), 16);
  return Array.from({ length: to - from + 1 }, (_, i) => [
    (from + i).toString(16).padStart(4, "0"),
    targets ? (targets[i] ?? "") : String.fromCharCode(first + i),
  ]);
}

function utf16(hex: string): string {
  const units = hex.replace(/\s/g, "").match(/.{4}/g) ?? [];
  return String.fromCharCode(...units.map((unit) => parseInt(unit, 16)));
}

/** The strings a content stream shows: each `Tj` or `TJ` operand decoded with the current font's CMap. */
function showText(
  stream: string,
  cmaps: Map<string, Map<string, string>>,
): string[] {
  const shown: string[] = [];
  let cmap: Map<string, string> | undefined;
  for (const op of stream.matchAll(
    /\/(\w+)\s+[\d.]+\s+Tf|(\[(?:[^\]]*)\]|<[\da-fA-F\s]*>)\s*T[jJ]/g,
  )) {
    if (op[1]) {
      cmap = cmaps.get(op[1]);
      continue;
    }
    const text = [...op[2].matchAll(/<([\da-fA-F\s]*)>/g)]
      .flatMap((hex) => hex[1].replace(/\s/g, "").match(/.{4}/g) ?? [])
      .map((glyph) => cmap?.get(glyph.toLowerCase()) ?? "")
      .join("");
    if (text) shown.push(text);
  }
  return shown;
}
