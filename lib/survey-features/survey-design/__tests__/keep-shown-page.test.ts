import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

const read = (id: string) =>
  readFileSync(createRequire(import.meta.url).resolve(id), "utf8");

describe("what keepShownPageTree relies on in Next", () => {
  it("keeps the tree in history state under that name", () => {
    // Act
    const router = read("next/dist/client/components/app-router.js");

    // Assert
    expect(router).toContain("state.__PRIVATE_NEXTJS_INTERNALS_TREE");
  });

  it("shows the current tree for an entry without one", () => {
    // Act
    const reducer = read(
      "next/dist/client/components/router-reducer/reducers/restore-reducer.js",
    );

    // Assert
    expect(reducer).toContain("treeToRestore = state.tree;");
  });
});
