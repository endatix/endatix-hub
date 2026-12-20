import { describe, expect, it } from "vitest";
import {
  compareToBudget,
  formatBudget,
  formatHeadroom,
  measureRoutes,
  readRouteFiles,
  rebaseline,
  rebaselineRefusal,
  renderSummary,
  shrinkOnly,
} from "../lib/bundle-budget.mjs";

// A tiny `next analyze export` stream: one page route with a bootstrap, a render-dependent and
// an async chunk group, plus an API route that ships no client JavaScript.
const CHUNK = "[client-fs]/_next/static/chunks";

function exportLines(groups: object[], meta: object = {}) {
  return [
    { type: "meta", schema_version: 1, route_count: 2, ...meta },
    { type: "module", ident: "[project]/app/page.tsx", path: "app/page.tsx" },
    { type: "route", route: "/forms", coverage: { groups: "exact" } },
    { type: "output", route: "/forms", filename: `${CHUNK}/main.js` },
    ...groups.map((group) => ({ type: "group", route: "/forms", ...group })),
    {
      type: "route",
      route: "/api/health",
      coverage: { groups: "exact" },
    },
    {
      type: "group",
      route: "/api/health",
      kind: "bootstrap",
      outputs: ["[output]/.next/server/chunks/health.js"],
    },
  ].map((record) => JSON.stringify(record));
}

const FORMS_GROUPS = [
  { kind: "bootstrap", outputs: [`${CHUNK}/main.js`, `${CHUNK}/main.css`] },
  {
    kind: "render_dependent",
    outputs: [`${CHUNK}/page.js`, `${CHUNK}/main.js`],
  },
  { kind: "async", outputs: [`${CHUNK}/editor.js`] },
  { kind: "async", outputs: ["[output]/.next/server/chunks/ssr/editor.js"] },
];

async function* stream(lines: string[]) {
  yield* lines;
}

describe("readRouteFiles", () => {
  it("splits each route's client JavaScript into initial and total files", async () => {
    // Act
    const routes = await readRouteFiles(stream(exportLines(FORMS_GROUPS)));

    // Assert
    expect([...routes.get("/forms")!.initial]).toEqual(
      ["main.js", "page.js"].map((f) => `${CHUNK}/${f}`),
    );
    expect([...routes.get("/forms")!.total]).toEqual(
      ["main.js", "page.js", "editor.js"].map((f) => `${CHUNK}/${f}`),
    );
    expect(routes.get("/api/health")!.total.size).toBe(0);
  });

  it("refuses an export schema it does not know", async () => {
    // Act
    const read = readRouteFiles(
      stream(exportLines(FORMS_GROUPS, { schema_version: 2 })),
    );

    // Assert
    await expect(read).rejects.toThrow("schema_version 2");
  });

  it("refuses a chunk group kind it does not know", async () => {
    // Act
    const read = readRouteFiles(
      stream(exportLines([{ kind: "prefetch", outputs: [] }])),
    );

    // Assert
    await expect(read).rejects.toThrow('chunk group kind "prefetch"');
  });

  it("refuses an export with no routes", async () => {
    // Act
    const read = readRouteFiles(
      stream([JSON.stringify({ type: "meta", schema_version: 1 })]),
    );

    // Assert
    await expect(read).rejects.toThrow("no routes");
  });

  it("refuses a route whose chunk groups the export could not list", async () => {
    // Arrange
    const lines = exportLines(FORMS_GROUPS).map((line) =>
      line.replace(
        '"coverage":{"groups":"exact"}',
        '"coverage":{"groups":"unknown"}',
      ),
    );

    // Act
    const read = readRouteFiles(stream(lines));

    // Assert
    await expect(read).rejects.toThrow('/forms has chunk groups "unknown"');
  });

  it("refuses an export that does not start with its meta record", async () => {
    // Act
    const read = readRouteFiles(stream(exportLines(FORMS_GROUPS).slice(1)));

    // Assert
    await expect(read).rejects.toThrow("no meta record");
  });

  it("refuses a chunk group of a route it has not seen", async () => {
    // Arrange
    const lines = exportLines(FORMS_GROUPS);
    const orphan = JSON.stringify({
      type: "group",
      route: "/x",
      kind: "async",
      outputs: [],
    });

    // Act
    const read = readRouteFiles(stream([lines[0], orphan, ...lines.slice(1)]));

    // Assert
    await expect(read).rejects.toThrow('chunk group of unknown route "/x"');
  });
});

describe("measureRoutes", () => {
  it("sums each file once per set and leaves out routes without client JavaScript", async () => {
    // Arrange
    const routes = await readRouteFiles(stream(exportLines(FORMS_GROUPS)));
    const sizes: Record<string, number> = {
      "main.js": 100,
      "page.js": 20,
      "editor.js": 7,
    };

    // Act
    const measured = measureRoutes(
      routes,
      (file: string) => sizes[file.split("/").pop()!],
    );

    // Assert
    expect(measured).toEqual({ "/forms": { initial: 120, total: 127 } });
  });
});

describe("compareToBudget", () => {
  // Main measured 1,000,000; the limit is that plus 2%.
  const budget = {
    "/forms": {
      initial: 1_020_000,
      total: 1_020_000,
      main: { initial: 1_000_000, total: 1_000_000 },
    },
  };

  function statusOf(
    head: { initial: number; total: number },
    metric = "initial",
  ) {
    const result = compareToBudget(budget, { "/forms": head }, 0.02);
    return {
      passed: result.passed,
      status: result.rows.find((r: { metric: string }) => r.metric === metric)!
        .status,
    };
  }

  it("passes a route up to its limit", () => {
    expect(statusOf({ initial: 1_020_000, total: 1_000_000 })).toEqual({
      passed: true,
      status: "within",
    });
  });

  it("fails a route one byte over its limit", () => {
    expect(statusOf({ initial: 1_020_001, total: 1_000_000 })).toEqual({
      passed: false,
      status: "over",
    });
  });

  it("checks total JavaScript as well as initial", () => {
    expect(statusOf({ initial: 1_000_000, total: 1_050_000 }, "total")).toEqual(
      { passed: false, status: "over" },
    );
  });

  it("fails a route more than the headroom below main until the budget is re-baselined", () => {
    expect(statusOf({ initial: 979_999, total: 1_000_000 })).toEqual({
      passed: false,
      status: "shrank",
    });
  });

  it("passes a route that shrank by no more than the headroom", () => {
    expect(statusOf({ initial: 980_000, total: 1_000_000 })).toEqual({
      passed: true,
      status: "within",
    });
  });

  it("passes a route at main's size", () => {
    expect(statusOf({ initial: 1_000_000, total: 1_000_000 })).toEqual({
      passed: true,
      status: "same",
    });
  });

  it("calls a route within 100 bytes of main the same, gzip noise included", () => {
    expect(statusOf({ initial: 1_000_100, total: 1_000_000 })).toMatchObject({
      status: "same",
    });
    expect(statusOf({ initial: 999_900, total: 1_000_000 })).toMatchObject({
      status: "same",
    });
    expect(statusOf({ initial: 1_000_101, total: 1_000_000 })).toMatchObject({
      status: "within",
    });
  });

  it("fails a budget entry with no main size instead of skipping the shrink check", () => {
    // Act
    const result = compareToBudget(
      { "/forms": { initial: 1_020_000, total: 1_020_000 } },
      { "/forms": { initial: 500_000, total: 1_000_000 } },
    );

    // Assert
    expect(result.passed).toBe(false);
    expect(result.rows.map((r: { status: string }) => r.status)).toEqual([
      "unbaselined",
      "unbaselined",
    ]);
  });

  it("fails a route missing from the budget and a budget entry whose route is gone", () => {
    // Act
    const result = compareToBudget(budget, {
      "/signin": { initial: 1, total: 1 },
    });

    // Assert
    expect(result.passed).toBe(false);
    expect(
      result.rows.map(
        (r: { route: string; status: string }) => `${r.route} ${r.status}`,
      ),
    ).toEqual([
      "/forms removed",
      "/forms removed",
      "/signin new",
      "/signin new",
    ]);
  });
});

describe("rebaseline", () => {
  it("resets every limit to the measured size plus headroom, up or down, adding new routes", () => {
    // Act
    const next = rebaseline(
      {
        "/a": { initial: 1_000, total: 2_001 },
        "/new": { initial: 5, total: 6 },
      },
      0.02,
    );

    // Assert
    expect(next).toEqual({
      "/a": {
        initial: 1_020,
        total: 2_042,
        main: { initial: 1_000, total: 2_001 },
      },
      "/new": { initial: 6, total: 7, main: { initial: 5, total: 6 } },
    });
  });
});

describe("shrinkOnly", () => {
  it("lowers a route that shrank, keeps a grown or same one, adds new routes and drops gone ones", () => {
    // Arrange
    const budget = {
      ...rebaseline({
        "/grew": { initial: 100_000, total: 200_000 },
        "/shrank": { initial: 100_000, total: 200_000 },
        "/noise": { initial: 100_000, total: 200_000 },
        "/gone": { initial: 1, total: 1 },
      }),
    };
    const measured = {
      "/grew": { initial: 119_000, total: 200_000 },
      "/shrank": { initial: 90_000, total: 200_000 },
      "/noise": { initial: 99_950, total: 200_000 },
      "/new": { initial: 5, total: 6 },
    };

    // Act
    const next = shrinkOnly(budget, measured, 0.02);

    // Assert
    expect(next).toEqual({
      "/grew": budget["/grew"],
      "/shrank": {
        initial: 91_800,
        total: 204_000,
        main: { initial: 90_000, total: 200_000 },
      },
      "/noise": budget["/noise"],
      "/new": { initial: 6, total: 7, main: { initial: 5, total: 6 } },
    });
  });

  it("never raises the limit of an entry that has no main size", () => {
    // Act
    const next = shrinkOnly(
      { "/a": { initial: 100, total: 100 } },
      { "/a": { initial: 500, total: 50 } },
      0.02,
    );

    // Assert
    expect(next["/a"]).toEqual({
      initial: 100,
      total: 51,
      main: { initial: 500, total: 50 },
    });
  });
});

describe("formatBudget", () => {
  it("writes the headroom, then routes in sorted order, one per line, so a raise is a one-line diff", () => {
    // Act
    const text = formatBudget(
      rebaseline({
        "/z": { initial: 100, total: 100 },
        "/a": { initial: 50, total: 50 },
      }),
      0.02,
    );

    // Assert
    expect(text.indexOf('"/a"')).toBeLessThan(text.indexOf('"/z"'));
    expect(text).toContain(
      '"/a": { "initial": 51, "total": 51, "main": { "initial": 50, "total": 50 } },\n',
    );
    expect(JSON.parse(text)).toEqual({
      headroom: 0.02,
      routes: {
        "/a": { initial: 51, total: 51, main: { initial: 50, total: 50 } },
        "/z": { initial: 102, total: 102, main: { initial: 100, total: 100 } },
      },
    });
  });
});

describe("renderSummary", () => {
  const entry = (main: number) => ({
    initial: Math.ceil(main * 1.02),
    total: Math.ceil(main * 1.02),
    main: { initial: main, total: main },
  });

  it("lists the failing rows first, with main's size beside the limit and the head", () => {
    // Arrange
    const result = compareToBudget(
      { "/forms": entry(1_000_000), "/signin": entry(500_000) },
      {
        "/forms": { initial: 1_030_000, total: 1_000_000 },
        "/signin": { initial: 500_000, total: 500_000 },
      },
      0.02,
    );

    // Act
    const summary = renderSummary(result);

    // Assert
    expect(summary).toContain("❌ 1 of 4 checks failed");
    expect(summary).toMatch(
      /\| `\/forms` \| initial \| 1,020,000 \| 1,000,000 \| 1,030,000 \| \+30,000 \(\+3\.0%\) \| ❌ over limit \|/,
    );
    expect(summary.indexOf("<details>")).toBeGreaterThan(
      summary.indexOf("over limit"),
    );
    expect(summary).toContain(
      "| `/signin` | total | 510,000 | 500,000 | 500,000 | 0 (0.0%) | ✅ same as main |",
    );
  });

  it("omits the changed table when every route is the size main measured", () => {
    // Arrange
    const result = compareToBudget(
      { "/a": entry(5_000) },
      { "/a": { initial: 5_000, total: 5_000 } },
      0.02,
    );

    // Act
    const summary = renderSummary(result);

    // Assert
    expect(summary).toContain("✅ 2 of 2 checks passed");
    expect(summary).not.toContain("### Changed");
  });
});

describe("rebaselineRefusal", () => {
  it("allows a clean main, or one where only bundle-budget.json changed", () => {
    expect(rebaselineRefusal("main", "")).toBeUndefined();
    expect(
      rebaselineRefusal("main", " M bundle-budget.json\n"),
    ).toBeUndefined();
  });

  it("refuses another branch and a detached head", () => {
    expect(rebaselineRefusal("feat/x", "")).toMatch(/on "feat\/x"/);
    expect(rebaselineRefusal("", "")).toMatch(/on ""/);
  });

  it("refuses a dirty tree and counts the changed files", () => {
    expect(
      rebaselineRefusal(
        "main",
        " M package.json\n?? notes.md\n M bundle-budget.json\n",
      ),
    ).toMatch(/dirty tree \(2 changed files\)/);
  });
});

describe("formatHeadroom", () => {
  it("prints the headroom as a percentage without float noise", () => {
    expect(formatHeadroom(0.02)).toBe("2%");
    expect(formatHeadroom(0.07)).toBe("7%");
    expect(formatHeadroom(0.025)).toBe("2.5%");
  });
});
