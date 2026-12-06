import { deflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { parseCmap, pdfText } from "../../e2e/utils/pdf-text";

const CMAP = `begincmap
2 beginbfchar
<0005> <0042>
<0006> <0066 0069>
endbfchar
2 beginbfrange
<0001> <0003> [<0053> <0075> <006e>]
<0010> <0012> <0061>
endbfrange
endcmap`;

function stream(id: number, text: string, deflate: boolean) {
  const data = deflate
    ? deflateSync(Buffer.from(text, "latin1"))
    : Buffer.from(text, "latin1");
  return Buffer.concat([
    Buffer.from(
      `${id} 0 obj\n<< /Length ${data.length}${deflate ? " /Filter /FlateDecode" : ""} >>\nstream\n`,
      "latin1",
    ),
    data,
    Buffer.from("\nendstream\nendobj\n", "latin1"),
  ]);
}

/** A two-font document shaped like a react-pdf export: Identity-H fonts, ToUnicode CMaps, hex TJ. */
const CONTENT =
  "BT\n/F1 12 Tf\n[<000100020003> -20 <0005>] TJ\n/F2 9 Tf\n<0001> Tj\n/F1 9 Tf\n<00060012> Tj\nET";

function samplePdf(content = CONTENT) {
  return Buffer.concat([
    Buffer.from(
      "%PDF-1.3\n1 0 obj\n<< /Type /Page /Resources << /Font << /F1 2 0 R /F2 4 0 R >> >> /Contents 6 0 R >>\nendobj\n",
      "latin1",
    ),
    Buffer.from(
      "2 0 obj\n<< /Type /Font /Encoding /Identity-H /ToUnicode 3 0 R >>\nendobj\n",
      "latin1",
    ),
    stream(3, CMAP, true),
    Buffer.from(
      "4 0 obj\n<< /Type /Font /Encoding /Identity-H /ToUnicode 5 0 R >>\nendobj\n",
      "latin1",
    ),
    stream(5, "1 beginbfchar\n<0001> <0021>\nendbfchar", false),
    stream(6, content, true),
  ]);
}

describe("pdfText", () => {
  it("decodes each shown string with its font's CMap, one per line", () => {
    expect(pdfText(samplePdf())).toBe("SunB\n!\nfic");
  });
});

describe("pdfText on text it cannot decode", () => {
  it("throws on a glyph missing from the font's CMap", () => {
    const pdf = samplePdf(CONTENT.replace("<0001> Tj", "<0009> Tj"));
    expect(() => pdfText(pdf)).toThrow(
      "Glyph 0009 of font /F2 is not in its CMap.",
    );
  });
});

describe("parseCmap", () => {
  it("reads bfchar, array bfrange and offset bfrange entries", () => {
    const map = parseCmap(CMAP);
    expect(map.get("0002")).toBe("u");
    expect(map.get("0006")).toBe("fi");
    expect(map.get("0011")).toBe("b");
  });
});
