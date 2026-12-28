import { REFUSED_TOKEN_CODES } from "@/lib/endatix-api/shared/error-codes";
import { describe, expect, it } from "vitest";
import { responseEndOf } from "../response-end";

describe("responseEndOf", () => {
  it.each([...REFUSED_TOKEN_CODES])(
    "reads the refused token code %s as a link that stopped",
    (code) => {
      expect(responseEndOf(code)).toBe("linkStopped");
    },
  );

  it("reads any other code as no end", () => {
    expect(responseEndOf("server_error")).toBeUndefined();
  });
});
