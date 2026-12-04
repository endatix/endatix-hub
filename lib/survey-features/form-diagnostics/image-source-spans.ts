import { Parser } from "htmlparser2";
import type { Field } from "./authored-image-fields";

export interface Span {
  start: number;
  end: number;
  source: string;
  reason?: string;
}

/** One attribute of a tag: its decoded value and its raw extent in the field text. */
type Attribute = { name: string; value: string; start: number; end: number };

const MALFORMED = "The HTML around this image is malformed. Edit it by hand.";
const NOT_SRC = "Not an unambiguous img src (for example, CSS or srcset).";

/** A repeated attribute, or an unquoted value a browser reports as a parse error. */
function malformed(attributes: Attribute[], text: string) {
  const names = attributes.map((attribute) => attribute.name);
  if (new Set(names).size !== names.length) return true;
  return attributes.some(({ start, end }) => {
    const raw = text.slice(start, end);
    const equals = raw.indexOf("=");
    if (equals < 0) return false;
    const value = raw.slice(equals + 1).trimStart();
    return !/^["']/.test(value) && /["'<=`]/.test(value);
  });
}

function imageSource(attributes: Attribute[], text: string): Span | undefined {
  const src = attributes.find((attribute) => attribute.name === "src");
  if (!src) return;
  const prefix = /^src[\t\n\f\r ]*=[\t\n\f\r ]*(["']?)/i.exec(text.slice(src.start, src.end));
  if (!prefix) return;
  const start = src.start + prefix[0].length;
  const end = src.end - prefix[1].length;
  // Character references decode into the attribute; the raw span is still the whole value.
  if (!/^data:image\//i.test(text.slice(start, end)) || !/^data:image\//i.test(src.value))
    return;
  return { start, end, source: src.value };
}

function htmlSources(text: string) {
  const matches = new Map<number, Span>();
  let broken = false;
  let attributes: Attribute[] = [];
  const parser = new Parser({
    onattribute(name, value) {
      attributes.push({ name, value, start: parser.startIndex, end: parser.endIndex });
    },
    onopentag(name) {
      if (name === "img" && malformed(attributes, text)) broken = true;
      const span = name === "img" ? imageSource(attributes, text) : undefined;
      if (span) matches.set(span.start, span);
      attributes = [];
    },
  });
  parser.end(text);
  return broken ? { matches: new Map<number, Span>(), reason: MALFORMED } : { matches, reason: NOT_SRC };
}

export function* sourceSpans(field: Field): Generator<Span> {
  if (field.kind === "native" && /^data:image\//i.test(field.text)) {
    yield { start: 0, end: field.text.length, source: field.text };
    return;
  }
  const html = field.kind === "html" ? htmlSources(field.text) : undefined;
  const reason = html?.reason ?? "This field cannot be replaced without changing its behavior.";
  for (const marker of field.text.matchAll(/data:image\//gi)) {
    const match = html?.matches.get(marker.index);
    yield match ?? { start: marker.index, end: marker.index, source: "", reason };
  }
}
