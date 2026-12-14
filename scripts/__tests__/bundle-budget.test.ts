import { describe, expect, it } from "vitest";
import {
  compareToBudget,
  formatBudget,
  lowerBudget,
  measureRoutes,
  readRouteFiles,
  renderSummary,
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
  const budget = { "/forms": { initial: 1_000_000, total: 1_000_000 } };

  function statusOf(
    head: { initial: number; total: number },
    metric = "initial",
  ) {
    const result = compareToBudget(budget, { "/forms": head });
    return {
      passed: result.passed,
      status: result.rows.find((r: { metric: string }) => r.metric === metric)!
        .status,
    };
  }

  it("passes a route that grows by 20 kB or less", () => {
    expect(statusOf({ initial: 1_020_000, total: 1_000_000 })).toEqual({
      passed: true,
      status: "grew",
    });
  });

  it("fails a route that grows by more than 20 kB", () => {
    expect(statusOf({ initial: 1_020_001, total: 1_000_000 })).toEqual({
      passed: false,
      status: "over",
    });
  });

  it("fails a small route that grows by more than 5%", () => {
    // Arrange
    const small = { "/signin": { initial: 100_000, total: 100_000 } };

    // Act
    const result = compareToBudget(small, {
      "/signin": { initial: 105_001, total: 105_000 },
    });

    // Assert
    expect(result.passed).toBe(false);
    expect(result.rows.map((r: { status: string }) => r.status)).toEqual([
      "over",
      "grew",
    ]);
  });

  it("checks total JavaScript as well as initial", () => {
    expect(statusOf({ initial: 1_000_000, total: 1_050_000 }, "total")).toEqual(
      { passed: false, status: "over" },
    );
  });

  it("fails a route that shrank by more than 1,000 bytes until the budget comes down to it", () => {
    expect(statusOf({ initial: 998_999, total: 1_000_000 })).toEqual({
      passed: false,
      status: "shrank",
    });
  });

  it("calls a change of 1,000 bytes or less either way gzip noise", () => {
    expect(statusOf({ initial: 1_001_000, total: 1_000_000 })).toEqual({
      passed: true,
      status: "noise",
    });
  });

  it("passes a route 1,000 bytes or less under budget, since gzip output varies by CPU", () => {
    expect(statusOf({ initial: 999_000, total: 1_000_000 })).toEqual({
      passed: true,
      status: "noise",
    });
  });

  it("passes a route on budget", () => {
    expect(statusOf({ initial: 1_000_000, total: 1_000_000 })).toEqual({
      passed: true,
      status: "same",
    });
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

describe("compareToBudget with main's last run", () => {
  const budget = { "/forms": { initial: 1_000_000, total: 1_000_000 } };
  // Main merged 16 kB of growth its report-only run did not stop.
  const main = { "/forms": { initial: 1_016_000, total: 1_000_000 } };

  function initialRow(head: number, base = main) {
    const result = compareToBudget(
      budget,
      { "/forms": { initial: head, total: 1_000_000 } },
      base,
    );
    const row = result.rows.find(
      (r: { metric: string }) => r.metric === "initial",
    )!;
    return { passed: result.passed, status: row.status, delta: row.delta };
  }

  it("checks growth against main when main is over the budget line", () => {
    expect(initialRow(1_030_000)).toEqual({
      passed: true,
      status: "grew",
      delta: 14_000,
    });
  });

  it("fails a route that grows more than 20 kB beyond main", () => {
    expect(initialRow(1_036_001).status).toBe("over");
  });

  it("passes a route smaller than main but still over its line", () => {
    expect(initialRow(1_010_000)).toEqual({
      passed: true,
      status: "below-main",
      delta: -6_000,
    });
  });

  it("still fails a route under its committed line until the budget comes down", () => {
    expect(initialRow(998_000).status).toBe("shrank");
  });

  it("shows main's size and the note in the summary when main's run was read", () => {
    const result = compareToBudget(
      budget,
      { "/forms": { initial: 1_030_000, total: 1_000_000 } },
      main,
    );

    const summary = renderSummary(result, { baseNote: "Main: run 42." });

    expect(summary).toContain(
      "| Route | JS | Budget | Main | Head | Change | Status |",
    );
    expect(summary).toContain("| 1,016,000 | 1,030,000 | +14,000 (+1.4%) |");
    expect(summary).toContain("Main: run 42.");
  });

  it("uses the budget line when main is under it", () => {
    const leaner = { "/forms": { initial: 990_000, total: 1_000_000 } };
    expect(initialRow(1_015_000, leaner)).toEqual({
      passed: true,
      status: "grew",
      delta: 15_000,
    });
  });
});

describe("lowerBudget", () => {
  it("lowers a route that shrank, adds new routes, drops gone ones and never raises one", () => {
    // Arrange
    const budget = {
      "/grew": { initial: 100_000, total: 200_000 },
      "/shrank": { initial: 100_000, total: 200_000 },
      "/noise": { initial: 100_000, total: 200_000 },
      "/gone": { initial: 1, total: 1 },
    };
    const measured = {
      "/grew": { initial: 119_000, total: 200_000 },
      "/shrank": { initial: 90_000, total: 200_000 },
      "/noise": { initial: 99_100, total: 200_000 },
      "/new": { initial: 5, total: 6 },
    };

    // Act
    const next = lowerBudget(budget, measured);

    // Assert
    expect(next).toEqual({
      "/grew": { initial: 100_000, total: 200_000 },
      "/shrank": { initial: 90_000, total: 200_000 },
      "/noise": { initial: 100_000, total: 200_000 },
      "/new": { initial: 5, total: 6 },
    });
  });
});

describe("formatBudget", () => {
  it("writes routes in sorted order, one per line, so a raise is a one-line diff", () => {
    // Act
    const text = formatBudget({
      "/z": { initial: 2, total: 3 },
      "/a": { initial: 1, total: 1 },
    });

    // Assert
    expect(text).toContain(
      '"/a": { "initial": 1, "total": 1 },\n    "/z": { "initial": 2, "total": 3 }\n',
    );
    expect(JSON.parse(text).routes).toEqual({
      "/a": { initial: 1, total: 1 },
      "/z": { initial: 2, total: 3 },
    });
  });
});

describe("renderSummary", () => {
  it("lists the failing rows first and every route in a collapsed table", () => {
    // Arrange
    const result = compareToBudget(
      {
        "/forms": { initial: 1_000_000, total: 1_000_000 },
        "/signin": { initial: 500_000, total: 500_000 },
      },
      {
        "/forms": { initial: 1_030_000, total: 1_000_000 },
        "/signin": { initial: 500_000, total: 500_000 },
      },
    );

    // Act
    const summary = renderSummary(result);

    // Assert
    expect(summary).toContain("❌ 1 of 4 checks failed");
    expect(summary).toMatch(
      /\| `\/forms` \| initial \| 1,000,000 \| 1,030,000 \| \+30,000 \(\+3\.0%\) \| ❌ over budget \|/,
    );
    expect(summary.indexOf("<details>")).toBeGreaterThan(
      summary.indexOf("over budget"),
    );
    expect(summary).toContain(
      "| `/signin` | total | 500,000 | 500,000 | 0 (0.0%) | ✅ on budget |",
    );
  });

  it("says every route is on budget when nothing changed beyond gzip noise", () => {
    // Arrange
    const result = compareToBudget(
      { "/a": { initial: 5_000, total: 5_000 } },
      { "/a": { initial: 5_000, total: 4_990 } },
    );

    // Act
    const summary = renderSummary(result);

    // Assert
    expect(summary).toContain("✅ 2 of 2 checks passed");
    expect(summary).not.toContain("### Changed");
  });
});
