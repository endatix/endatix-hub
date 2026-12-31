import { describe, expect, it } from "vitest";
import { findChangedNumbers, quoteNumber } from "../changed-numbers";

const changed = (text: string) =>
  findChangedNumbers(text).map(({ token, becomes }) => [token, becomes]);

describe("findChangedNumbers", () => {
  it("names a whole number a browser would save differently", () => {
    // Act & Assert
    expect(changed('{"a": 9007199254740993}')).toEqual([
      ["9007199254740993", "9007199254740992"],
    ]);
  });

  it.each([
    "9007199254740992",
    "-9007199254740992",
    "100000000000000000000",
    "12345678901234567000",
    "1e21",
    "1.2345678901234568e+22",
    "0.10000000000000001",
    "9007199254740993.5",
    "-0",
    "0e999",
  ])("accepts %s, which keeps its value or is not whole", (number) => {
    // Act & Assert
    expect(changed(`[${number}]`)).toEqual([]);
  });

  it.each([
    ["12345678901234567890", "12345678901234567000"],
    ["-9007199254740993", "-9007199254740992"],
    ["9007199254740993.0", "9007199254740992"],
  ])("refuses %s", (number, becomes) => {
    // Act & Assert
    expect(changed(`[${number}]`)).toEqual([[number, becomes]]);
  });

  it("says a number too large for a browser would be left empty", () => {
    // Act & Assert
    expect(changed('{"a": 1e400}')).toEqual([["1e400", undefined]]);
  });

  it("ignores digits in text, names and comments", () => {
    // Arrange
    const text = `{
      "9007199254740993": "id 9007199254740993 \\" 9007199254740993",
      'b': '9007199254740993', // 9007199254740993
      /* 9007199254740993 */
      q9007199254740993: 1
    }`;

    // Act & Assert
    expect(changed(text)).toEqual([]);
  });

  it("reads a very long number quickly", () => {
    // Arrange
    const number = `1${"0".repeat(1_000_000)}1`;
    const started = performance.now();

    // Act & Assert
    expect(findChangedNumbers(`[${number}]`)).toHaveLength(1);
    expect(performance.now() - started).toBeLessThan(500);
  });

  it("says where the number is, and quotes it", () => {
    // Arrange
    const text = '{\n  "a": 9007199254740993,\n  "b": 2\n}';

    // Act
    const [found] = findChangedNumbers(text);

    // Assert
    expect(found).toMatchObject({ row: 1, column: 7 });
    expect(quoteNumber(text, found)).toBe(
      '{\n  "a": "9007199254740993",\n  "b": 2\n}',
    );
  });
});

describe("findChangedNumbers on a very long string", () => {
  // An image kept inside the survey as a data URL is one string this long.
  it.each([
    ["plain text", `"${"x".repeat(20_000_000)}"`],
    ["escaped quotes", `"${'\\"'.repeat(10_000_000)}"`],
    ["escaped backslashes", `'${"\\\\".repeat(10_000_000)}'`],
    ["escapes between text", `"${"ab\\n".repeat(5_000_000)}"`],
  ])("reads past 20 million characters of %s", (_, long) => {
    // Act & Assert
    expect(changed(`{"a": ${long}, "b": 9007199254740993}`)).toEqual([
      ["9007199254740993", "9007199254740992"],
    ]);
  });

  it.each([
    '"never closed 9007199254740993',
    "'never closed \\' 9007199254740993",
  ])("ends an unfinished string at its line: %s", (unfinished) => {
    // Act
    const found = findChangedNumbers(`[${unfinished}\n9007199254740993]`);

    // Assert
    expect(found).toMatchObject([{ row: 1, column: 0 }]);
  });

  it("carries a string over a line that ends in a backslash", () => {
    // Act & Assert
    expect(changed('["a\\\n9007199254740993", 1]')).toEqual([]);
  });
});
