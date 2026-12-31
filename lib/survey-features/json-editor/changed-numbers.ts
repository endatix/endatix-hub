/** A whole number in JSON text that would be saved differently once a browser has read it. */
export type ChangedNumber = {
  token: string;
  /** What the browser would save; `undefined` for a number too large to save at all. */
  becomes?: string;
  at: number;
  row: number;
  column: number;
};

/** A quote opens text; comments and names are matched only so that their digits are passed over. */
const PASSED_OVER = [
  /["']/,
  /\/\/[^\n]*/,
  /\/\*[\s\S]*?(?:\*\/|$)/,
  /[A-Za-z_$][\w$]*/, // a name
];
const NUMBER = /(\d+(?:\.\d*)?(?:[eE][+-]?\d+)?)/;
/** Line breaks are matched to count the rows. */
const PARTS = new RegExp(
  [...PASSED_OVER, NUMBER, /\n/].map((part) => part.source).join("|"),
  "g",
);

/**
 * Where the string opened at `from` ends: after its closing quote, or at the end of its line.
 * Read by hand: a regular expression overflows the stack on a few million characters.
 */
function endOfString(text: string, from: number) {
  const quote = text[from];
  let at = from + 1;
  for (; at < text.length && text[at] !== "\n"; at++) {
    if (text[at] === quote) return at + 1;
    if (text[at] === "\\") at++;
  }
  return at;
}

/** A number's digits without zeros at either end, and the power of ten they are times. */
function valueOf(number: string) {
  const [mantissa, exponent = "0"] = number.toLowerCase().split("e");
  const [whole, fraction = ""] = mantissa.split(".");
  const digits = whole + fraction;
  let start = 0;
  let end = digits.length;
  while (digits[start] === "0") start++;
  while (end > start && digits[end - 1] === "0") end--;
  if (start === end) return { digits: "", power: 0 };
  const power = Number(exponent) - fraction.length + digits.length - end;
  return { digits: digits.slice(start, end), power };
}

function savedAs(token: string): string | undefined | false {
  const typed = valueOf(token);
  if (typed.power < 0) return false;
  const read = Number(token);
  if (!Number.isFinite(read)) return undefined;
  const saved = String(read);
  const kept = valueOf(saved);
  const isKept = kept.digits === typed.digits && kept.power === typed.power;
  return isKept ? false : saved;
}

type NumberPlace = {
  number: string;
  index: number;
  row: number;
  rowStart: number;
};

function changedNumberAt(
  text: string,
  { number, index, row, rowStart }: NumberPlace,
): ChangedNumber | undefined {
  const becomes = savedAs(number);
  if (becomes === false) return undefined;
  // The minus sign is not part of the match; the value is changed the same way with it.
  const sign = text[index - 1] === "-" ? "-" : "";
  const at = index - sign.length;
  return {
    token: sign + number,
    becomes: becomes === undefined ? undefined : sign + becomes,
    at,
    row,
    column: at - rowStart,
  };
}

export function findChangedNumbers(text: string): ChangedNumber[] {
  const found: ChangedNumber[] = [];
  let row = 0;
  let rowStart = 0;
  PARTS.lastIndex = 0;
  for (let match = PARTS.exec(text); match; match = PARTS.exec(text)) {
    const { 0: part, 1: number, index } = match;
    if (part === '"' || part === "'") {
      PARTS.lastIndex = endOfString(text, index);
    } else if (part === "\n") {
      row++;
      rowStart = index + 1;
    }
    if (!number) continue;
    const changed = changedNumberAt(text, { number, index, row, rowStart });
    if (changed) found.push(changed);
  }
  return found;
}

export function changedNumberMessage({ becomes }: ChangedNumber) {
  const result =
    becomes === undefined
      ? "is too large for a browser and would be left empty"
      : `is too long for a browser and would become ${becomes}`;
  return `This number ${result}. Put it in quotes to keep it.`;
}

export function quoteNumber(text: string, { at, token }: ChangedNumber) {
  return `${text.slice(0, at)}"${token}"${text.slice(at + token.length)}`;
}
