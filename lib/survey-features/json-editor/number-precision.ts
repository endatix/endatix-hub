import { visit } from "jsonc-parser";

export const NUMBER_PRECISION_MESSAGE =
  "The designer cannot represent a number in this JSON exactly. Your text is kept. Undo the edit or use a quoted string for an exact identifier.";

// Compare decimal values, not spellings: 1.20e1 and 12 round-trip equally.
function decimalKey(literal: string) {
  const [mantissa, exponent = "0"] = literal.toLowerCase().split("e");
  const [integer, fraction = ""] = mantissa.replace(/^-/, "").split(".");
  const digits = (integer + fraction).replace(/^0+/, "");
  if (!digits) return "0";
  const significant = digits.replace(/0+$/, "");
  const scale = Number(exponent) - fraction.length + digits.length - significant.length;
  return `${mantissa.startsWith("-") ? "-" : ""}${significant}e${scale}`;
}

export function losesNumberPrecision(source: string) {
  let lossy = false;
  visit(source, { onLiteralValue(value, offset, length) {
    if (typeof value !== "number" || lossy) return;
    const literal = source.slice(offset, offset + length);
    const encoded = JSON.stringify(value);
    lossy = encoded === "null" || (encoded !== literal && decimalKey(encoded) !== decimalKey(literal));
  } });
  return lossy;
}
