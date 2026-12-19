import { describe, expect, it } from "vitest";
import { isFormVersion } from "@/lib/utils/type-validators";

describe("isFormVersion", () => {
  it.each(["0", "7", "9223372036854775807"])("accepts %s", (version) => {
    expect(isFormVersion(version)).toBe(true);
  });

  it.each(["", "07", "-1", "1.5", '"7"', "9223372036854775808", 7])(
    "rejects %j",
    (version) => {
      expect(isFormVersion(version)).toBe(false);
    },
  );
});
